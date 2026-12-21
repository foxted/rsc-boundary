import { readFileSync } from "node:fs";
import { basename } from "node:path";
import {
  NEXT_ROUTE_ENTRY_NAMES,
  NEXT_REQUIRED_CLIENT_BASENAMES,
} from "./constants";
import { parseSourceFile } from "./parse-module";
import { toProjectId } from "./paths";
import { describeImport } from "./resolve";
import { scanSourceFiles } from "./scan";
import { loadTsconfigPaths } from "./tsconfig-paths";
import type {
  BoundaryKind,
  Framework,
  ModuleGraph,
  ParsedModule,
  ResolvedImport,
} from "./types";

export function isNextRouteEntry(file: string): boolean {
  const parts = file.split("/");
  if (!parts.includes("app")) return false;
  const base = parts[parts.length - 1] ?? "";
  const name = base.replace(/\.(tsx|ts|jsx|js|mjs|cjs)$/, "");
  return NEXT_ROUTE_ENTRY_NAMES.has(name);
}

export function isStartRouteFile(file: string): boolean {
  const parts = file.split("/");
  const routesIdx = parts.lastIndexOf("routes");
  if (routesIdx === -1) return false;
  const base = parts[parts.length - 1] ?? "";
  if (base.includes(".gen.")) return false;
  return true;
}

export function isRouteEntry(file: string, framework: Framework): boolean {
  return framework === "next" ? isNextRouteEntry(file) : isStartRouteFile(file);
}

export function isNextRequiredClientFile(file: string): boolean {
  return NEXT_REQUIRED_CLIENT_BASENAMES.has(basename(file));
}

function followNamedExport(
  files: Map<string, ParsedModule>,
  file: string,
  importedName: string,
  seen: Set<string>,
): string | null {
  const key = `${file}#${importedName}`;
  if (seen.has(key)) return null;
  seen.add(key);
  const mod = files.get(file);
  if (!mod) return null;

  for (const imp of mod.imports) {
    if (!imp.isExport || !imp.resolvedFile) continue;
    if (imp.isStar) {
      const hit = followNamedExport(
        files,
        imp.resolvedFile,
        importedName,
        seen,
      );
      if (hit) return hit;
      continue;
    }
    for (const name of imp.names) {
      if (name.isTypeOnly) continue;
      if (
        name.localName === importedName ||
        name.importedName === importedName
      ) {
        return (
          followNamedExport(files, imp.resolvedFile, name.importedName, seen) ??
          imp.resolvedFile
        );
      }
    }
  }
  return file;
}

function attachRuntimeTargets(
  files: Map<string, ParsedModule>,
  edges: Map<string, ResolvedImport[]>,
): void {
  for (const [file, mod] of files) {
    const resolved = edges.get(file) ?? [];
    for (const imp of mod.imports) {
      const match = resolved.find(
        (edge) =>
          edge.specifier === imp.specifier &&
          edge.loc.line === imp.loc.line &&
          edge.loc.column === imp.loc.column,
      );
      imp.resolvedFile = match?.toFile ?? null;
    }
  }
}

/**
 * Resolve a JSX tag import specifier + imported name to the implementing module.
 * Follows barrel re-exports (`export * from`, `export { X } from`).
 */
export function resolveExportOrigin(
  files: Map<string, ParsedModule>,
  fromFile: string,
  specifier: string,
  importedName: string | null,
  edges: Map<string, ResolvedImport[]>,
): string | null {
  const resolved = (edges.get(fromFile) ?? []).find(
    (edge) => edge.specifier === specifier,
  );
  if (!resolved?.toFile) return null;
  if (!importedName || importedName === "*" || importedName === "default") {
    return resolved.toFile;
  }
  return (
    followNamedExport(files, resolved.toFile, importedName, new Set()) ??
    resolved.toFile
  );
}

function dfsReachable(
  start: Iterable<string>,
  edges: Map<string, ResolvedImport[]>,
  skip: Set<string> = new Set(),
): Set<string> {
  const seen = new Set<string>();
  const stack = [...start];
  while (stack.length > 0) {
    const file = stack.pop();
    if (!file || seen.has(file)) continue;
    seen.add(file);
    for (const edge of edges.get(file) ?? []) {
      if (!edge.toFile) continue;
      if (skip.has(edge.toFile)) continue;
      stack.push(edge.toFile);
    }
  }
  return seen;
}

export function buildModuleGraph(
  projectRoot: string,
  framework: Framework,
): ModuleGraph {
  const tsconfig = loadTsconfigPaths(projectRoot);
  const absFiles = scanSourceFiles(projectRoot);
  const files = new Map<string, ParsedModule>();
  const edges = new Map<string, ResolvedImport[]>();

  for (const absPath of absFiles) {
    const file = toProjectId(projectRoot, absPath);
    let text: string;
    try {
      text = readFileSync(absPath, "utf8");
    } catch {
      continue;
    }
    const parsed = parseSourceFile(absPath, file, text);
    files.set(file, parsed);
  }

  for (const parsed of files.values()) {
    const resolved: ResolvedImport[] = [];
    for (const imp of parsed.imports) {
      if (imp.isTypeOnly) continue;
      const runtimeNames = imp.names.filter((n) => !n.isTypeOnly);
      if (imp.names.length > 0 && runtimeNames.length === 0 && !imp.isStar) {
        continue;
      }
      resolved.push(
        describeImport(
          imp.specifier,
          parsed.file,
          parsed.absPath,
          imp.loc,
          tsconfig,
          (abs) => toProjectId(projectRoot, abs),
        ),
      );
    }
    edges.set(parsed.file, resolved);
  }

  attachRuntimeTargets(files, edges);

  const clientEntryPoints = [...files.values()]
    .filter((mod) => mod.directive === "use client")
    .map((mod) => mod.file)
    .sort();

  const clientReachable = dfsReachable(clientEntryPoints, edges);
  const clientEntrySet = new Set(clientEntryPoints);

  const serverSeeds: string[] = [];
  for (const file of files.keys()) {
    if (clientEntrySet.has(file)) continue;
    if (isRouteEntry(file, framework)) serverSeeds.push(file);
  }
  const serverReachable = dfsReachable(serverSeeds, edges, clientEntrySet);

  const importedBy = new Map<string, string[]>();
  for (const [from, list] of edges) {
    for (const edge of list) {
      if (!edge.toFile) continue;
      const bucket = importedBy.get(edge.toFile) ?? [];
      bucket.push(from);
      importedBy.set(edge.toFile, bucket);
    }
  }
  for (const [key, value] of importedBy) {
    importedBy.set(key, [...new Set(value)].sort());
  }

  const kindByFile = new Map<string, BoundaryKind>();
  for (const file of files.keys()) {
    if (clientEntryPoints.includes(file)) {
      kindByFile.set(file, "client-entry");
      continue;
    }
    const fromClient = clientReachable.has(file);
    const fromServer = serverReachable.has(file);
    if (fromClient && fromServer) {
      kindByFile.set(file, "shared");
    } else if (fromClient) {
      kindByFile.set(file, "client-inherited");
    } else {
      kindByFile.set(file, "server");
    }
  }

  return {
    framework,
    projectRoot,
    files,
    edges,
    kindByFile,
    clientEntryPoints,
    importedBy,
  };
}

export function shortestClientChains(
  graph: ModuleGraph,
  target: string,
  limit = 8,
): string[][] {
  const reverse = graph.importedBy;
  const chains: string[][] = [];
  const queue: { node: string; path: string[] }[] = [
    { node: target, path: [target] },
  ];
  const seen = new Set<string>([target]);

  while (queue.length > 0 && chains.length < limit) {
    const current = queue.shift();
    if (!current) break;
    if (graph.clientEntryPoints.includes(current.node)) {
      chains.push([...current.path].reverse());
      continue;
    }
    for (const parent of reverse.get(current.node) ?? []) {
      if (seen.has(parent) && parent !== target) continue;
      seen.add(parent);
      queue.push({ node: parent, path: [...current.path, parent] });
    }
  }

  chains.sort(
    (a, b) => a.length - b.length || a.join("\0").localeCompare(b.join("\0")),
  );
  return chains;
}
