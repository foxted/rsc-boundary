import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { buildModuleGraph, shortestClientChains } from "./build-graph";
import { resolveFramework } from "./detect-framework";
import { findProjectRoot, isDirectory } from "./project";
import { toPosix, toProjectId } from "./paths";
import { runRules } from "./rules";
import { AnalyzerError } from "./types";
import type {
  AnalysisResult,
  AnalyzeOptions,
  BoundaryGraph,
  FileExplanation,
  Finding,
} from "./types";

function matchesFilters(
  file: string,
  includeFiles?: string[],
  includePrefixes?: string[],
): boolean {
  const id = toPosix(file);
  if (includeFiles && includeFiles.length > 0) {
    const set = new Set(includeFiles.map(toPosix));
    if (!set.has(id)) return false;
  }
  if (includePrefixes && includePrefixes.length > 0) {
    const ok = includePrefixes.some((prefix) => {
      const p = toPosix(prefix).replace(/\/$/, "");
      return id === p || id.startsWith(`${p}/`);
    });
    if (!ok) return false;
  }
  return true;
}

function filterFindings(
  findings: Finding[],
  includeFiles?: string[],
  includePrefixes?: string[],
): Finding[] {
  if (
    (!includeFiles || includeFiles.length === 0) &&
    (!includePrefixes || includePrefixes.length === 0)
  ) {
    return findings;
  }
  return findings.filter((f) =>
    matchesFilters(f.file, includeFiles, includePrefixes),
  );
}

function summarize(findings: Finding[]): AnalysisResult["summary"] {
  let error = 0;
  let warning = 0;
  for (const f of findings) {
    if (f.severity === "error") error += 1;
    else warning += 1;
  }
  return { error, warning };
}

export function analyzeProject(options: AnalyzeOptions): AnalysisResult {
  const projectRoot = resolve(options.projectRoot);
  const framework = resolveFramework(projectRoot, options.framework ?? "auto");
  const graph = buildModuleGraph(projectRoot, framework);
  const findings = filterFindings(
    runRules(graph),
    options.includeFiles,
    options.includePrefixes,
  );
  return {
    version: 1,
    framework,
    projectRoot,
    filesAnalyzed: graph.files.size,
    findings,
    summary: summarize(findings),
  };
}

export function buildBoundaryGraph(options: AnalyzeOptions): BoundaryGraph {
  const projectRoot = resolve(options.projectRoot);
  const framework = resolveFramework(projectRoot, options.framework ?? "auto");
  const graph = buildModuleGraph(projectRoot, framework);
  const nodes = [...graph.files.keys()]
    .sort()
    .filter((file) =>
      matchesFilters(file, options.includeFiles, options.includePrefixes),
    )
    .map((file) => ({
      file,
      kind: graph.kindByFile.get(file) ?? "server",
      directive: graph.files.get(file)?.directive ?? null,
    }));
  const nodeSet = new Set(nodes.map((n) => n.file));
  const edges = [...graph.edges.entries()]
    .flatMap(([from, list]) =>
      list
        .filter((edge) => edge.toFile)
        .filter(
          (edge) =>
            nodeSet.has(from) ||
            (edge.toFile ? nodeSet.has(edge.toFile) : false),
        )
        .map((edge) => ({
          from,
          to: edge.toFile as string,
          specifier: edge.specifier,
        })),
    )
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));

  return {
    framework,
    nodes,
    edges,
    clientEntryPoints: graph.clientEntryPoints.filter((file) =>
      nodeSet.has(file),
    ),
  };
}

function kindReason(
  kind: FileExplanation["kind"],
  directive: FileExplanation["directive"],
): string {
  switch (kind) {
    case "client-entry":
      return "File has a 'use client' directive, so it is a client bundle entry.";
    case "client-inherited":
      return "File has no 'use client' directive but is imported from a Client Component, so it ships in the client bundle.";
    case "shared":
      return "File is imported from both Server and Client modules.";
    case "server":
      return directive === "use server"
        ? "File has a 'use server' directive and is not reachable from a 'use client' entry."
        : "File is not reachable from a 'use client' entry point.";
  }
}

export function explainFile(
  filePath: string,
  options: Omit<AnalyzeOptions, "includeFiles">,
): FileExplanation {
  const projectRoot = resolve(options.projectRoot);
  const abs = resolve(filePath);
  if (!existsSync(abs) || isDirectory(abs)) {
    throw new AnalyzerError(`File not found: ${filePath}`);
  }
  const framework = resolveFramework(projectRoot, options.framework ?? "auto");
  const graph = buildModuleGraph(projectRoot, framework);
  const file = toProjectId(projectRoot, abs);
  const mod = graph.files.get(file);
  if (!mod) {
    throw new AnalyzerError(
      `${file} is not a scanned source file in ${projectRoot}.`,
    );
  }
  const kind = graph.kindByFile.get(file) ?? "server";
  const imports = (graph.edges.get(file) ?? [])
    .map((edge) => edge.toFile ?? edge.specifier)
    .filter((value, index, all) => all.indexOf(value) === index)
    .sort();
  const importedBy = graph.importedBy.get(file) ?? [];
  const clientChains =
    kind === "server" ? [] : shortestClientChains(graph, file);
  return {
    file,
    kind,
    directive: mod.directive,
    reason: kindReason(kind, mod.directive),
    clientChains,
    importedBy,
    imports,
  };
}

export function resolveAnalyzeTarget(
  pathArg: string | undefined,
  cwd: string,
): { projectRoot: string; includeFiles?: string[]; targetPath: string } {
  const targetPath = resolve(cwd, pathArg ?? cwd);
  if (!existsSync(targetPath)) {
    throw new AnalyzerError(`Path not found: ${pathArg}`);
  }
  const projectRoot = findProjectRoot(targetPath);
  if (targetPath === projectRoot) {
    return { projectRoot, targetPath };
  }
  if (isDirectory(targetPath)) {
    return {
      projectRoot,
      targetPath,
      includeFiles: undefined,
    };
  }
  return {
    projectRoot,
    targetPath,
    includeFiles: [toProjectId(projectRoot, targetPath)],
  };
}

export function prefixForTarget(
  projectRoot: string,
  targetPath: string,
): string | undefined {
  if (targetPath === projectRoot) return undefined;
  if (!isDirectory(targetPath)) return undefined;
  return toProjectId(projectRoot, targetPath);
}
