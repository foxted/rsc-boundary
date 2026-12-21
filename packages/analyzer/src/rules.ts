import { isPublicEnvName, severityFor } from "./constants";
import {
  isNextRequiredClientFile,
  isRouteEntry,
  resolveExportOrigin,
  shortestClientChains,
} from "./build-graph";
import type {
  Finding,
  Location,
  ModuleGraph,
  ParsedModule,
  PropKind,
} from "./types";

function finding(
  ruleId: Finding["ruleId"],
  file: string,
  loc: Location,
  message: string,
  fixHint: string,
  chain?: string[],
): Finding {
  return {
    ruleId,
    severity: severityFor(ruleId),
    message,
    file,
    line: loc.line,
    column: loc.column,
    endLine: loc.endLine,
    endColumn: loc.endColumn,
    ...(chain && chain.length > 0 ? { chain } : {}),
    fixHint,
  };
}

function firstSignalLoc(mod: ParsedModule): Location {
  const signals = mod.clientSignals;
  const all = [
    ...signals.hooks,
    ...signals.eventHandlers,
    ...signals.browserGlobals,
    ...signals.classComponents,
  ];
  const sorted = all.sort((a, b) => a.line - b.line || a.column - b.column);
  return sorted[0] ?? { line: 1, column: 1, endLine: 1, endColumn: 1 };
}

function directiveLoc(): Location {
  return { line: 1, column: 1, endLine: 1, endColumn: 13 };
}

function clientChain(graph: ModuleGraph, file: string): string[] | undefined {
  const chains = shortestClientChains(graph, file, 1);
  const chain = chains[0];
  return chain && chain.length > 0 ? chain : undefined;
}

function propKindLabel(kind: PropKind): string {
  switch (kind) {
    case "function":
      return "a function";
    case "date":
      return "a Date";
    case "map":
      return "a Map";
    case "set":
      return "a Set";
    case "regexp":
      return "a RegExp";
    case "class-instance":
      return "a class instance";
    case "symbol":
      return "a symbol";
  }
}

function unnecessaryUseClient(graph: ModuleGraph): Finding[] {
  const out: Finding[] = [];
  for (const mod of graph.files.values()) {
    if (mod.directive !== "use client") continue;
    if (mod.hasClientFeatures) continue;
    if (graph.framework === "next" && isNextRequiredClientFile(mod.file)) {
      continue;
    }
    out.push(
      finding(
        "unnecessary-use-client",
        mod.file,
        directiveLoc(),
        `File has 'use client' but uses no client hooks, browser APIs, event handlers, or class components.`,
        `Remove 'use client' from ${mod.file}. Server Components can render Client Components as children; keep the directive on the leaf that actually needs the browser.`,
      ),
    );
  }
  return out;
}

function clientBoundaryTooHigh(graph: ModuleGraph): Finding[] {
  const out: Finding[] = [];
  for (const mod of graph.files.values()) {
    if (mod.directive !== "use client") continue;
    if (!isRouteEntry(mod.file, graph.framework)) continue;
    if (graph.framework === "next" && isNextRequiredClientFile(mod.file)) {
      continue;
    }
    out.push(
      finding(
        "client-boundary-too-high",
        mod.file,
        directiveLoc(),
        `Route entry has 'use client', so the whole route ships in the client bundle.`,
        `Extract hooks, event handlers, and browser APIs into a nested Client Component. Keep the route file (${mod.file}) as a Server Component.`,
      ),
    );
  }
  return out;
}

function serverImportInClient(graph: ModuleGraph): Finding[] {
  const out: Finding[] = [];
  for (const mod of graph.files.values()) {
    const kind = graph.kindByFile.get(mod.file);
    if (
      kind !== "client-entry" &&
      kind !== "client-inherited" &&
      kind !== "shared"
    ) {
      continue;
    }
    const chain = clientChain(graph, mod.file);

    for (const edge of graph.edges.get(mod.file) ?? []) {
      if (edge.isServerOnly) {
        out.push(
          finding(
            "server-import-in-client",
            mod.file,
            edge.loc,
            `Client-reachable module imports 'server-only'.`,
            `Move this import to a Server Component, or split the file so Node/server APIs are not reachable from a 'use client' entry.`,
            chain,
          ),
        );
      }
      if (edge.isNodeBuiltin) {
        out.push(
          finding(
            "server-import-in-client",
            mod.file,
            edge.loc,
            `Client-reachable module imports Node.js builtin '${edge.specifier}'.`,
            `Import '${edge.specifier}' only from a Server Component or a server-only module. Do not pull Node built-ins into the client graph.`,
            chain,
          ),
        );
      }
    }

    for (const env of mod.envAccesses) {
      if (isPublicEnvName(env.name)) continue;
      const label =
        env.name === "*" ? "process.env[dynamic]" : `process.env.${env.name}`;
      out.push(
        finding(
          "server-import-in-client",
          mod.file,
          env.loc,
          `Client-reachable module reads non-public env var ${label}.`,
          `Expose only NEXT_PUBLIC_* or VITE_* (or NODE_ENV) to client code. Keep secrets on the server.`,
          chain,
        ),
      );
    }
  }
  return out;
}

function isClientComponentModule(
  graph: ModuleGraph,
  fromFile: string,
  specifier: string | null,
  importedName: string | null,
): boolean {
  if (!specifier) return false;
  const origin = resolveExportOrigin(
    graph.files,
    fromFile,
    specifier,
    importedName,
    graph.edges,
  );
  if (!origin) return false;
  return graph.files.get(origin)?.directive === "use client";
}

function nonSerializableProp(graph: ModuleGraph): Finding[] {
  const out: Finding[] = [];
  for (const mod of graph.files.values()) {
    const kind = graph.kindByFile.get(mod.file);
    if (kind === "client-entry" || kind === "client-inherited") continue;
    if (mod.directive === "use client") continue;

    for (const jsx of mod.jsxUsages) {
      if (
        !isClientComponentModule(
          graph,
          mod.file,
          jsx.tagSpecifier,
          jsx.tagImportedName,
        )
      ) {
        continue;
      }
      for (const prop of jsx.props) {
        if (prop.isServerAction) continue;
        out.push(
          finding(
            "non-serializable-prop",
            mod.file,
            prop.loc,
            `Server Component passes ${propKindLabel(prop.kind)} prop '${prop.name}' to Client Component '${jsx.tag}'.`,
            prop.kind === "function"
              ? `Pass serializable data, or a Server Action ('use server' / createServerFn). Do not pass inline callbacks into Client Components.`
              : `Serialize this value (ISO string, JSON, number) before passing it across the server/client boundary.`,
          ),
        );
      }
    }
  }
  return out;
}

function missingUseClient(graph: ModuleGraph): Finding[] {
  const out: Finding[] = [];
  for (const mod of graph.files.values()) {
    if (mod.directive === "use client") continue;
    if (!mod.hasClientFeatures) continue;
    const kind = graph.kindByFile.get(mod.file);
    if (kind === "client-inherited" || kind === "shared") continue;
    const loc = firstSignalLoc(mod);
    out.push(
      finding(
        "missing-use-client",
        mod.file,
        loc,
        `Server module uses client-only APIs without a 'use client' directive.`,
        `Add 'use client' at the top of ${mod.file}, or move hooks / event handlers / browser APIs into a dedicated Client Component.`,
      ),
    );
  }
  return out;
}

export function runRules(graph: ModuleGraph): Finding[] {
  const findings = [
    ...unnecessaryUseClient(graph),
    ...clientBoundaryTooHigh(graph),
    ...serverImportInClient(graph),
    ...nonSerializableProp(graph),
    ...missingUseClient(graph),
  ];
  findings.sort(
    (a, b) =>
      a.file.localeCompare(b.file) ||
      a.line - b.line ||
      a.column - b.column ||
      a.ruleId.localeCompare(b.ruleId),
  );
  return findings;
}
