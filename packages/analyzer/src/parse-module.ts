import ts from "typescript";
import {
  BROWSER_GLOBALS,
  CLIENT_HOOKS,
  isJsxEventHandlerName,
} from "./constants";
import type {
  ClientSignals,
  Directive,
  EnvAccess,
  JsxProp,
  JsxUsage,
  Location,
  ModuleImport,
  NamedImport,
  ParsedModule,
  PropKind,
} from "./types";

type BindingKind =
  | "function"
  | "class"
  | "variable"
  | "import"
  | "param"
  | "other";

interface Binding {
  kind: BindingKind;
  isServerAction: boolean;
  isCreateServerFn: boolean;
  constructedType: PropKind | null;
  importSpecifier: string | null;
  importName: string | null;
}

type Scope = Map<string, Binding>;

function locOf(sourceFile: ts.SourceFile, node: ts.Node): Location {
  const start = sourceFile.getLineAndCharacterOfPosition(
    node.getStart(sourceFile),
  );
  const end = sourceFile.getLineAndCharacterOfPosition(node.getEnd());
  return {
    line: start.line + 1,
    column: start.character + 1,
    endLine: end.line + 1,
    endColumn: end.character + 1,
  };
}

function scriptKindFor(fileName: string): ts.ScriptKind {
  if (fileName.endsWith(".tsx")) return ts.ScriptKind.TSX;
  if (fileName.endsWith(".ts")) return ts.ScriptKind.TS;
  if (fileName.endsWith(".jsx")) return ts.ScriptKind.JSX;
  return ts.ScriptKind.JS;
}

function getFileDirective(sourceFile: ts.SourceFile): Directive | null {
  for (const stmt of sourceFile.statements) {
    if (ts.isExpressionStatement(stmt) && ts.isStringLiteral(stmt.expression)) {
      const text = stmt.expression.text;
      if (text === "use client" || text === "use server") return text;
      continue;
    }
    break;
  }
  return null;
}

function hasUseServerPrologue(
  body: ts.ConciseBody | ts.Block | ts.ModuleBlock,
): boolean {
  const statements =
    ts.isBlock(body) || ts.isModuleBlock(body) ? body.statements : null;
  if (!statements) return false;
  for (const stmt of statements) {
    if (ts.isExpressionStatement(stmt) && ts.isStringLiteral(stmt.expression)) {
      if (stmt.expression.text === "use server") return true;
      continue;
    }
    break;
  }
  return false;
}

function unwrap(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (
    ts.isAsExpression(current) ||
    ts.isTypeAssertionExpression(current) ||
    ts.isParenthesizedExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isNonNullExpression(current)
  ) {
    current = current.expression;
  }
  return current;
}

function isCreateServerFnExpr(expr: ts.Expression): boolean {
  let current: ts.Expression = unwrap(expr);
  while (ts.isCallExpression(current)) {
    const callee = current.expression;
    if (ts.isIdentifier(callee) && callee.text === "createServerFn")
      return true;
    if (ts.isPropertyAccessExpression(callee)) {
      current = callee.expression;
      continue;
    }
    break;
  }
  return false;
}

function constructedTypeOf(expr: ts.Expression): PropKind | null {
  const inner = unwrap(expr);
  if (ts.isNewExpression(inner)) {
    const ctor = inner.expression;
    const name = ts.isIdentifier(ctor)
      ? ctor.text
      : ts.isPropertyAccessExpression(ctor) && ts.isIdentifier(ctor.name)
        ? ctor.name.text
        : null;
    if (name === "Date") return "date";
    if (name === "Map" || name === "WeakMap") return "map";
    if (name === "Set" || name === "WeakSet") return "set";
    if (name === "RegExp") return "regexp";
    return "class-instance";
  }
  if (ts.isRegularExpressionLiteral(inner)) return "regexp";
  if (
    ts.isCallExpression(inner) &&
    ts.isIdentifier(inner.expression) &&
    inner.expression.text === "Symbol"
  ) {
    return "symbol";
  }
  return null;
}

function isFunctionLikeExpr(expr: ts.Expression): boolean {
  const inner = unwrap(expr);
  return (
    ts.isArrowFunction(inner) ||
    ts.isFunctionExpression(inner) ||
    ts.isClassExpression(inner)
  );
}

function functionIsServerAction(expr: ts.Expression): boolean {
  const inner = unwrap(expr);
  if (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)) {
    return hasUseServerPrologue(inner.body);
  }
  return false;
}

function lookup(scopes: Scope[], name: string): Binding | undefined {
  for (let i = scopes.length - 1; i >= 0; i -= 1) {
    const found = scopes[i]?.get(name);
    if (found) return found;
  }
  return undefined;
}

function isPropertyNameIdentifier(node: ts.Identifier): boolean {
  const parent = node.parent;
  if (!parent) return false;
  if (ts.isPropertyAccessExpression(parent) && parent.name === node)
    return true;
  if (ts.isPropertyAssignment(parent) && parent.name === node) return true;
  if (ts.isMethodDeclaration(parent) && parent.name === node) return true;
  if (ts.isJsxAttribute(parent) && parent.name === node) return true;
  if (ts.isEnumMember(parent) && parent.name === node) return true;
  if (ts.isQualifiedName(parent) && parent.right === node) return true;
  return false;
}

function tagNameText(tag: ts.JsxTagNameExpression): string | null {
  if (ts.isIdentifier(tag)) return tag.text;
  if (ts.isPropertyAccessExpression(tag) && ts.isIdentifier(tag.expression)) {
    return tag.expression.text;
  }
  if (ts.isJsxNamespacedName(tag))
    return `${tag.namespace.text}:${tag.name.text}`;
  return null;
}

function addBinding(scope: Scope, name: string, binding: Binding): void {
  scope.set(name, binding);
}

function collectDeclaredNames(
  name: ts.BindingName,
  binding: Binding,
  scope: Scope,
): void {
  if (ts.isIdentifier(name)) {
    addBinding(scope, name.text, binding);
    return;
  }
  const visitBinding = (n: ts.BindingName): void => {
    if (ts.isIdentifier(n)) {
      addBinding(scope, n.text, { ...binding, kind: "other" });
      return;
    }
    for (const el of n.elements) {
      if (ts.isOmittedExpression(el) || ts.isBindingElement(el) === false)
        continue;
      visitBinding(el.name);
    }
  };
  visitBinding(name);
}

function classifyExpr(
  expr: ts.Expression,
  scopes: Scope[],
): {
  kind: PropKind | null;
  isServerAction: boolean;
} {
  const inner = unwrap(expr);
  if (isCreateServerFnExpr(inner)) {
    return { kind: "function", isServerAction: true };
  }
  if (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)) {
    return {
      kind: "function",
      isServerAction: functionIsServerAction(inner),
    };
  }
  const constructed = constructedTypeOf(inner);
  if (constructed) return { kind: constructed, isServerAction: false };

  if (ts.isIdentifier(inner)) {
    const binding = lookup(scopes, inner.text);
    if (!binding) return { kind: null, isServerAction: false };
    if (binding.isCreateServerFn || binding.isServerAction) {
      return { kind: "function", isServerAction: true };
    }
    if (binding.kind === "function") {
      return { kind: "function", isServerAction: false };
    }
    if (binding.kind === "class") {
      return { kind: "function", isServerAction: false };
    }
    if (binding.constructedType) {
      return { kind: binding.constructedType, isServerAction: false };
    }
  }

  if (ts.isObjectLiteralExpression(inner)) {
    for (const prop of inner.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const nested = classifyExpr(prop.initializer, scopes);
      if (nested.kind && !nested.isServerAction) return nested;
    }
  }
  if (ts.isArrayLiteralExpression(inner)) {
    for (const el of inner.elements) {
      if (ts.isOmittedExpression(el) || ts.isSpreadElement(el)) continue;
      const nested = classifyExpr(el, scopes);
      if (nested.kind && !nested.isServerAction) return nested;
    }
  }
  return { kind: null, isServerAction: false };
}

function calleeHookName(expr: ts.LeftHandSideExpression): string | null {
  if (ts.isIdentifier(expr)) return expr.text;
  if (ts.isPropertyAccessExpression(expr) && ts.isIdentifier(expr.name)) {
    return expr.name.text;
  }
  return null;
}

function jsxAttributeName(attr: ts.JsxAttribute): string {
  const name = attr.name;
  if (ts.isJsxNamespacedName(name)) {
    return `${name.namespace.text}:${name.name.text}`;
  }
  return name.text;
}

export function parseSourceFile(
  absPath: string,
  file: string,
  text: string,
): ParsedModule {
  const sourceFile = ts.createSourceFile(
    absPath,
    text,
    ts.ScriptTarget.Latest,
    true,
    scriptKindFor(absPath),
  );

  const imports: ModuleImport[] = [];
  const clientSignals: ClientSignals = {
    hooks: [],
    browserGlobals: [],
    eventHandlers: [],
    classComponents: [],
  };
  const jsxUsages: JsxUsage[] = [];
  const envAccesses: EnvAccess[] = [];

  const moduleScope: Scope = new Map();
  const scopes: Scope[] = [moduleScope];

  function pushScope(): Scope {
    const scope: Scope = new Map();
    scopes.push(scope);
    return scope;
  }

  function popScope(): void {
    scopes.pop();
  }

  function recordImport(
    specifier: string,
    loc: Location,
    isTypeOnly: boolean,
    isExport: boolean,
    isStar: boolean,
    names: NamedImport[],
  ): void {
    imports.push({ specifier, isTypeOnly, isExport, isStar, names, loc });
  }

  function handleImportDeclaration(node: ts.ImportDeclaration): void {
    if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier))
      return;
    const specifier = node.moduleSpecifier.text;
    const loc = locOf(sourceFile, node.moduleSpecifier);
    const isTypeOnly = node.importClause?.isTypeOnly === true;
    const names: NamedImport[] = [];
    const clause = node.importClause;
    if (clause?.name) {
      names.push({
        importedName: "default",
        localName: clause.name.text,
        isTypeOnly,
      });
      addBinding(moduleScope, clause.name.text, {
        kind: "import",
        isServerAction: false,
        isCreateServerFn: false,
        constructedType: null,
        importSpecifier: specifier,
        importName: "default",
      });
    }
    const bindings = clause?.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) {
      names.push({
        importedName: "*",
        localName: bindings.name.text,
        isTypeOnly,
      });
      addBinding(moduleScope, bindings.name.text, {
        kind: "import",
        isServerAction: false,
        isCreateServerFn: false,
        constructedType: null,
        importSpecifier: specifier,
        importName: "*",
      });
    }
    if (bindings && ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) {
        const importedName = el.propertyName?.text ?? el.name.text;
        names.push({
          importedName,
          localName: el.name.text,
          isTypeOnly: isTypeOnly || el.isTypeOnly,
        });
        addBinding(moduleScope, el.name.text, {
          kind: "import",
          isServerAction: false,
          isCreateServerFn: false,
          constructedType: null,
          importSpecifier: specifier,
          importName: importedName,
        });
      }
    }
    recordImport(specifier, loc, isTypeOnly, false, false, names);
  }

  function handleExportDeclaration(node: ts.ExportDeclaration): void {
    if (!node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier))
      return;
    const specifier = node.moduleSpecifier.text;
    const loc = locOf(sourceFile, node.moduleSpecifier);
    const isTypeOnly = node.isTypeOnly;
    const names: NamedImport[] = [];
    let isStar = false;
    if (!node.exportClause) {
      isStar = true;
    } else if (ts.isNamespaceExport(node.exportClause)) {
      isStar = true;
      names.push({
        importedName: "*",
        localName: node.exportClause.name.text,
        isTypeOnly,
      });
    } else if (ts.isNamedExports(node.exportClause)) {
      for (const el of node.exportClause.elements) {
        names.push({
          importedName: el.propertyName?.text ?? el.name.text,
          localName: el.name.text,
          isTypeOnly: isTypeOnly || el.isTypeOnly,
        });
      }
    }
    recordImport(specifier, loc, isTypeOnly, true, isStar, names);
  }

  function handleFunctionLike(
    node:
      | ts.FunctionDeclaration
      | ts.FunctionExpression
      | ts.ArrowFunction
      | ts.MethodDeclaration,
  ): void {
    const name =
      "name" in node && node.name && ts.isIdentifier(node.name)
        ? node.name.text
        : null;
    const isServerAction = node.body ? hasUseServerPrologue(node.body) : false;
    if (name) {
      addBinding(scopes[scopes.length - 1] ?? moduleScope, name, {
        kind: "function",
        isServerAction,
        isCreateServerFn: false,
        constructedType: null,
        importSpecifier: null,
        importName: null,
      });
    }
    const bodyScope = pushScope();
    for (const param of node.parameters) {
      collectDeclaredNames(
        param.name,
        {
          kind: "param",
          isServerAction: false,
          isCreateServerFn: false,
          constructedType: null,
          importSpecifier: null,
          importName: null,
        },
        bodyScope,
      );
    }
    if (node.body) visit(node.body);
    popScope();
  }

  function handleJsx(
    node: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  ): void {
    const tag = tagNameText(node.tagName);
    if (!tag) return;
    const props: JsxProp[] = [];
    for (const attr of node.attributes.properties) {
      if (ts.isJsxSpreadAttribute(attr)) continue;
      if (!ts.isJsxAttribute(attr)) continue;
      const attrName = jsxAttributeName(attr);
      if (isJsxEventHandlerName(attrName)) {
        clientSignals.eventHandlers.push(locOf(sourceFile, attr));
      }
      const initializer = attr.initializer;
      if (!initializer || ts.isStringLiteral(initializer)) continue;
      if (!ts.isJsxExpression(initializer) || !initializer.expression) continue;
      const classified = classifyExpr(initializer.expression, scopes);
      if (!classified.kind) continue;
      props.push({
        name: attrName,
        loc: locOf(sourceFile, initializer.expression),
        kind: classified.kind,
        isServerAction: classified.isServerAction,
      });
    }
    let tagSpecifier: string | null = null;
    let tagImportedName: string | null = null;
    if (/^[A-Z]/.test(tag)) {
      const binding = lookup(scopes, tag);
      if (binding?.importSpecifier) {
        tagSpecifier = binding.importSpecifier;
        tagImportedName = binding.importName;
      }
    }
    jsxUsages.push({
      tag,
      tagSpecifier,
      tagImportedName,
      loc: locOf(sourceFile, node.tagName),
      props,
    });
  }

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node)) {
      handleImportDeclaration(node);
      return;
    }
    if (ts.isExportDeclaration(node)) {
      handleExportDeclaration(node);
      return;
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      recordImport(
        node.arguments[0].text,
        locOf(sourceFile, node.arguments[0]),
        false,
        false,
        false,
        [],
      );
    }

    if (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) {
      handleFunctionLike(node);
      return;
    }
    if (ts.isFunctionExpression(node) || ts.isArrowFunction(node)) {
      handleFunctionLike(node);
      return;
    }

    if (ts.isClassDeclaration(node)) {
      if (node.name) {
        addBinding(scopes[scopes.length - 1] ?? moduleScope, node.name.text, {
          kind: "class",
          isServerAction: false,
          isCreateServerFn: false,
          constructedType: "class-instance",
          importSpecifier: null,
          importName: null,
        });
      }
      const heritage = node.heritageClauses ?? [];
      for (const clause of heritage) {
        for (const type of clause.types) {
          const text = type.expression.getText(sourceFile);
          if (
            text === "Component" ||
            text === "PureComponent" ||
            text.endsWith(".Component") ||
            text.endsWith(".PureComponent")
          ) {
            clientSignals.classComponents.push(locOf(sourceFile, node));
          }
        }
      }
    }

    if (ts.isVariableDeclaration(node) && node.name) {
      const init = node.initializer;
      const isFn = init ? isFunctionLikeExpr(init) : false;
      const isServerAction = init ? functionIsServerAction(init) : false;
      const isCreateServerFn = init ? isCreateServerFnExpr(init) : false;
      const constructedType = init ? constructedTypeOf(init) : null;
      collectDeclaredNames(
        node.name,
        {
          kind: isFn ? "function" : "variable",
          isServerAction,
          isCreateServerFn,
          constructedType,
          importSpecifier: null,
          importName: null,
        },
        scopes[scopes.length - 1] ?? moduleScope,
      );
    }

    if (
      ts.isBlock(node) ||
      ts.isModuleBlock(node) ||
      ts.isCaseClause(node) ||
      ts.isDefaultClause(node)
    ) {
      pushScope();
      ts.forEachChild(node, visit);
      popScope();
      return;
    }

    if (ts.isCallExpression(node)) {
      const hook = calleeHookName(node.expression);
      if (hook && CLIENT_HOOKS.has(hook)) {
        clientSignals.hooks.push(locOf(sourceFile, node.expression));
      }
    }

    if (ts.isIdentifier(node) && !isPropertyNameIdentifier(node)) {
      if (BROWSER_GLOBALS.has(node.text) && !lookup(scopes, node.text)) {
        clientSignals.browserGlobals.push(locOf(sourceFile, node));
      }
    }

    if (ts.isPropertyAccessExpression(node)) {
      const obj = node.expression;
      if (
        ts.isPropertyAccessExpression(obj) &&
        ts.isIdentifier(obj.expression) &&
        obj.expression.text === "process" &&
        obj.name.text === "env"
      ) {
        envAccesses.push({
          name: node.name.text,
          loc: locOf(sourceFile, node),
        });
      }
    }
    if (ts.isElementAccessExpression(node)) {
      const obj = node.expression;
      if (
        ts.isPropertyAccessExpression(obj) &&
        ts.isIdentifier(obj.expression) &&
        obj.expression.text === "process" &&
        obj.name.text === "env"
      ) {
        const arg = node.argumentExpression;
        const name = arg && ts.isStringLiteral(arg) ? arg.text : "*";
        envAccesses.push({ name, loc: locOf(sourceFile, node) });
      }
    }

    if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      handleJsx(node);
    }

    ts.forEachChild(node, visit);
  }

  ts.forEachChild(sourceFile, visit);

  const hasClientFeatures =
    clientSignals.hooks.length > 0 ||
    clientSignals.browserGlobals.length > 0 ||
    clientSignals.eventHandlers.length > 0 ||
    clientSignals.classComponents.length > 0;

  return {
    file,
    absPath,
    directive: getFileDirective(sourceFile),
    imports,
    clientSignals,
    jsxUsages,
    envAccesses,
    hasClientFeatures,
  };
}
