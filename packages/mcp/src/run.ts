import { existsSync } from "node:fs";
import {
  AnalyzerError,
  analyzeProject,
  buildBoundaryGraph,
  explainFile,
  prefixForTarget,
  resolveAnalyzeTarget,
  type BoundaryGraph,
  type BoundaryKind,
  type Finding,
  type Framework,
  type FrameworkOption,
  type RuleId,
  type Severity,
} from "@rsc-boundary/analyzer";
import { changedFiles, filesSince } from "./git";
import { isInsideRoot, resolveUserPath, toProjectRelative } from "./path-util";

const DEFAULT_MAX_NODES = 200;

export interface Diagnostic {
  rule: RuleId;
  severity: Severity;
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
  message: string;
  fix: string;
  chain?: string[];
}

export interface CheckBoundariesInput {
  path?: string;
  files?: string[];
  framework?: FrameworkOption;
  changed?: boolean;
  since?: string;
  severity?: Severity;
  rules?: RuleId[];
}

export interface CheckBoundariesResult {
  framework: Framework;
  projectRoot: string;
  filesAnalyzed: number;
  diagnostics: Diagnostic[];
  summary: {
    error: number;
    warning: number;
    total: number;
  };
}

export interface ExplainFileInput {
  file: string;
  projectRoot?: string;
  framework?: FrameworkOption;
}

export interface ExplainFileResult {
  file: string;
  kind: BoundaryKind;
  directive: "use client" | "use server" | null;
  reason: string;
  clientChains: string[][];
  importedBy: string[];
  imports: string[];
  diagnostics: Diagnostic[];
}

export interface GetBoundaryGraphInput {
  path?: string;
  framework?: FrameworkOption;
  maxNodes?: number;
}

export interface GraphSummary {
  nodeCount: number;
  edgeCount: number;
  clientEntryCount: number;
  returnedNodes: number;
  truncated: boolean;
  byKind: Record<BoundaryKind, number>;
}

export interface GetBoundaryGraphResult {
  framework: Framework;
  nodes: BoundaryGraph["nodes"];
  edges: BoundaryGraph["edges"];
  clientEntryPoints: string[];
  summary: GraphSummary;
}

function requirePath(input: string | undefined, label: string): string {
  if (input === undefined || input.length === 0) {
    throw new AnalyzerError(`${label} is required`);
  }
  return input;
}

function intersect(
  a: string[] | undefined,
  b: string[] | undefined,
): string[] | undefined {
  if (!a && !b) return undefined;
  if (!a) return b;
  if (!b) return a;
  const set = new Set(b);
  return a.filter((file) => set.has(file));
}

function toDiagnostic(finding: Finding): Diagnostic {
  return {
    rule: finding.ruleId,
    severity: finding.severity,
    file: finding.file,
    line: finding.line,
    column: finding.column,
    endLine: finding.endLine,
    endColumn: finding.endColumn,
    message: finding.message,
    fix: finding.fixHint,
    ...(finding.chain && finding.chain.length > 0
      ? { chain: finding.chain }
      : {}),
  };
}

function summarize(
  diagnostics: Diagnostic[],
): CheckBoundariesResult["summary"] {
  let error = 0;
  let warning = 0;
  for (const item of diagnostics) {
    if (item.severity === "error") error += 1;
    else warning += 1;
  }
  return { error, warning, total: diagnostics.length };
}

function projectFilesFromAbs(
  projectRoot: string,
  absFiles: string[],
): string[] {
  return [...new Set(absFiles)]
    .map((file) => toProjectRelative(projectRoot, file))
    .filter((file) => file.length > 0 && !file.startsWith(".."));
}

function gitIncludeFiles(
  input: CheckBoundariesInput,
  cwd: string,
  projectRoot: string,
): string[] | undefined {
  if (!input.changed && !input.since) return undefined;
  const abs = [
    ...(input.changed ? changedFiles(cwd) : []),
    ...(input.since ? filesSince(cwd, input.since) : []),
  ];
  return projectFilesFromAbs(projectRoot, abs);
}

function resolveExisting(input: string, cwd: string, label: string): string {
  const resolved = resolveUserPath(input, cwd);
  if (!existsSync(resolved)) {
    throw new AnalyzerError(`${label} not found: ${input}`);
  }
  return resolved;
}

function specifiedFiles(
  files: string[] | undefined,
  cwd: string,
  projectRoot: string,
): string[] | undefined {
  if (!files || files.length === 0) return undefined;
  const rel: string[] = [];
  for (const file of files) {
    const abs = resolveExisting(file, cwd, "File");
    if (!isInsideRoot(projectRoot, abs)) {
      throw new AnalyzerError(`File is outside project root: ${file}`);
    }
    rel.push(toProjectRelative(projectRoot, abs));
  }
  return rel;
}

function countByKind(
  nodes: BoundaryGraph["nodes"],
): Record<BoundaryKind, number> {
  const byKind: Record<BoundaryKind, number> = {
    server: 0,
    "client-entry": 0,
    "client-inherited": 0,
    shared: 0,
  };
  for (const node of nodes) {
    byKind[node.kind] += 1;
  }
  return byKind;
}

function truncateGraph(
  graph: BoundaryGraph,
  maxNodes: number,
): Pick<BoundaryGraph, "nodes" | "edges" | "clientEntryPoints"> & {
  truncated: boolean;
} {
  if (graph.nodes.length <= maxNodes) {
    return {
      nodes: graph.nodes,
      edges: graph.edges,
      clientEntryPoints: graph.clientEntryPoints,
      truncated: false,
    };
  }
  const preferred = new Set(graph.clientEntryPoints);
  const ordered = [
    ...graph.nodes.filter((node) => preferred.has(node.file)),
    ...graph.nodes.filter((node) => !preferred.has(node.file)),
  ].slice(0, maxNodes);
  const nodeSet = new Set(ordered.map((node) => node.file));
  return {
    nodes: ordered,
    edges: graph.edges.filter(
      (edge) => nodeSet.has(edge.from) && nodeSet.has(edge.to),
    ),
    clientEntryPoints: graph.clientEntryPoints.filter((file) =>
      nodeSet.has(file),
    ),
    truncated: true,
  };
}

export function runCheckBoundaries(
  input: CheckBoundariesInput,
  cwd: string,
): CheckBoundariesResult {
  const target = resolveAnalyzeTarget(input.path ?? cwd, cwd);
  const includePrefixes = prefixForTarget(
    target.projectRoot,
    target.targetPath,
  );
  const gitFiles = gitIncludeFiles(input, cwd, target.projectRoot);
  const listed = specifiedFiles(input.files, cwd, target.projectRoot);
  const includeFiles = intersect(
    intersect(target.includeFiles, gitFiles),
    listed,
  );
  const result = analyzeProject({
    projectRoot: target.projectRoot,
    framework: input.framework ?? "auto",
    includeFiles,
    includePrefixes: includePrefixes ? [includePrefixes] : undefined,
  });
  let diagnostics = result.findings.map(toDiagnostic);
  if (input.severity) {
    diagnostics = diagnostics.filter(
      (item) => item.severity === input.severity,
    );
  }
  if (input.rules && input.rules.length > 0) {
    const allow = new Set(input.rules);
    diagnostics = diagnostics.filter((item) => allow.has(item.rule));
  }
  return {
    framework: result.framework,
    projectRoot: result.projectRoot,
    filesAnalyzed: result.filesAnalyzed,
    diagnostics,
    summary: summarize(diagnostics),
  };
}

export function runExplainFile(
  input: ExplainFileInput,
  cwd: string,
): ExplainFileResult {
  const filePath = resolveExisting(
    requirePath(input.file, "file"),
    cwd,
    "File",
  );
  const projectRoot = input.projectRoot
    ? resolveExisting(input.projectRoot, cwd, "projectRoot")
    : resolveAnalyzeTarget(filePath, cwd).projectRoot;
  const explanation = explainFile(filePath, {
    projectRoot,
    framework: input.framework ?? "auto",
  });
  const analysis = analyzeProject({
    projectRoot,
    framework: input.framework ?? "auto",
    includeFiles: [explanation.file],
  });
  return {
    ...explanation,
    diagnostics: analysis.findings.map(toDiagnostic),
  };
}

export function runGetBoundaryGraph(
  input: GetBoundaryGraphInput,
  cwd: string,
): GetBoundaryGraphResult {
  const target = resolveAnalyzeTarget(input.path ?? cwd, cwd);
  const includePrefixes = prefixForTarget(
    target.projectRoot,
    target.targetPath,
  );
  const graph = buildBoundaryGraph({
    projectRoot: target.projectRoot,
    framework: input.framework ?? "auto",
    includeFiles: target.includeFiles,
    includePrefixes: includePrefixes ? [includePrefixes] : undefined,
  });
  const maxNodes = input.maxNodes ?? DEFAULT_MAX_NODES;
  const sliced = truncateGraph(graph, maxNodes);
  return {
    framework: graph.framework,
    nodes: sliced.nodes,
    edges: sliced.edges,
    clientEntryPoints: sliced.clientEntryPoints,
    summary: {
      nodeCount: graph.nodes.length,
      edgeCount: graph.edges.length,
      clientEntryCount: graph.clientEntryPoints.length,
      returnedNodes: sliced.nodes.length,
      truncated: sliced.truncated,
      byKind: countByKind(graph.nodes),
    },
  };
}
