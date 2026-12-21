export type Framework = "next" | "start";
export type FrameworkOption = Framework | "auto";

export type Directive = "use client" | "use server";

export type BoundaryKind =
  | "server"
  | "client-entry"
  | "client-inherited"
  | "shared";

export type Severity = "error" | "warning";

export type RuleId =
  | "unnecessary-use-client"
  | "client-boundary-too-high"
  | "server-import-in-client"
  | "non-serializable-prop"
  | "missing-use-client";

export interface RuleDefinition {
  id: RuleId;
  severity: Severity;
  description: string;
}

export interface Location {
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface Finding {
  ruleId: RuleId;
  severity: Severity;
  message: string;
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  chain?: string[];
  fixHint: string;
}

export interface AnalyzeOptions {
  /** Project root directory (folder containing package.json). */
  projectRoot: string;
  framework?: FrameworkOption;
  /**
   * If set, only emit findings whose file is in this set
   * (project-relative posix paths).
   */
  includeFiles?: string[];
  /**
   * If set, only emit findings whose file is under one of these
   * project-relative posix prefixes (directories).
   */
  includePrefixes?: string[];
}

export interface AnalysisResult {
  version: 1;
  framework: Framework;
  projectRoot: string;
  filesAnalyzed: number;
  findings: Finding[];
  summary: {
    error: number;
    warning: number;
  };
}

export interface FileExplanation {
  file: string;
  kind: BoundaryKind;
  directive: Directive | null;
  reason: string;
  clientChains: string[][];
  importedBy: string[];
  imports: string[];
}

export interface GraphNode {
  file: string;
  kind: BoundaryKind;
  directive: Directive | null;
}

export interface GraphEdge {
  from: string;
  to: string;
  specifier: string;
}

export interface BoundaryGraph {
  framework: Framework;
  nodes: GraphNode[];
  edges: GraphEdge[];
  clientEntryPoints: string[];
}

export interface NamedImport {
  importedName: string;
  localName: string;
  isTypeOnly: boolean;
}

export interface ModuleImport {
  specifier: string;
  isTypeOnly: boolean;
  isExport: boolean;
  isStar: boolean;
  names: NamedImport[];
  loc: Location;
  /** Filled in after module resolution. */
  resolvedFile?: string | null;
}

export type PropKind =
  | "function"
  | "date"
  | "map"
  | "set"
  | "regexp"
  | "class-instance"
  | "symbol";

export interface JsxProp {
  name: string;
  loc: Location;
  kind: PropKind;
  isServerAction: boolean;
}

export interface JsxUsage {
  tag: string;
  /** Import specifier the tag was imported from, if any. */
  tagSpecifier: string | null;
  /** Imported name (`default` for default imports). */
  tagImportedName: string | null;
  loc: Location;
  props: JsxProp[];
}

export interface EnvAccess {
  name: string;
  loc: Location;
}

export interface ClientSignals {
  hooks: Location[];
  browserGlobals: Location[];
  eventHandlers: Location[];
  classComponents: Location[];
}

export interface ParsedModule {
  file: string;
  absPath: string;
  directive: Directive | null;
  imports: ModuleImport[];
  clientSignals: ClientSignals;
  jsxUsages: JsxUsage[];
  envAccesses: EnvAccess[];
  hasClientFeatures: boolean;
}

export interface ResolvedImport {
  specifier: string;
  fromFile: string;
  /** Project-relative file id when resolved to a source file. */
  toFile: string | null;
  isExternal: boolean;
  isNodeBuiltin: boolean;
  isServerOnly: boolean;
  loc: Location;
}

export interface ModuleGraph {
  framework: Framework;
  projectRoot: string;
  files: Map<string, ParsedModule>;
  /** fromFile -> resolved imports */
  edges: Map<string, ResolvedImport[]>;
  kindByFile: Map<string, BoundaryKind>;
  clientEntryPoints: string[];
  /** Reverse edges: toFile -> fromFiles */
  importedBy: Map<string, string[]>;
}

export class AnalyzerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnalyzerError";
  }
}
