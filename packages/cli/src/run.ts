import { resolve } from "node:path";
import {
  AnalyzerError,
  analyzeProject,
  buildBoundaryGraph,
  explainFile,
  prefixForTarget,
  resolveAnalyzeTarget,
} from "@rsc-boundary/analyzer";
import { changedFiles, filesSince } from "./git";
import {
  formatExplainText,
  formatFindingsText,
  formatGraphText,
  formatSarif,
  shouldFail,
  toJson,
} from "./format";
import { parseCli, UsageError, helpText, type ParsedCli } from "./parse-args";
import { toProjectRelative } from "./path-util";
import { runHook } from "./hook";
import { runInitHooks } from "./init-hooks";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

function cliVersion(): string {
  const pkgPath = join(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "package.json",
  );
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string };
  return pkg.version;
}

function gitIncludeFiles(
  flags: ParsedCli,
  cwd: string,
  projectRoot: string,
): string[] | undefined {
  if (!flags.changed && !flags.since) return undefined;
  const abs = [
    ...(flags.changed ? changedFiles(cwd) : []),
    ...(flags.since ? filesSince(cwd, flags.since) : []),
  ];
  const rel = [...new Set(abs)]
    .map((file) => toProjectRelative(projectRoot, file))
    .filter((file) => file && !file.startsWith(".."));
  return rel;
}

function runCheck(flags: ParsedCli, cwd: string): RunResult {
  const target = resolveAnalyzeTarget(flags.pathArg, cwd);
  const includePrefixes = prefixForTarget(
    target.projectRoot,
    target.targetPath,
  );
  const gitFiles = gitIncludeFiles(flags, cwd, target.projectRoot);
  const includeFiles = intersect(target.includeFiles, gitFiles);
  const result = analyzeProject({
    projectRoot: target.projectRoot,
    framework: flags.framework,
    includeFiles,
    includePrefixes: includePrefixes ? [includePrefixes] : undefined,
  });

  let stdout: string;
  if (flags.format === "json") stdout = toJson(result);
  else if (flags.format === "sarif") stdout = formatSarif(result, cliVersion());
  else stdout = formatFindingsText(result);

  return {
    stdout,
    stderr: "",
    exitCode: shouldFail(result, flags.failOn) ? 1 : 0,
  };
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

function runExplain(flags: ParsedCli, cwd: string): RunResult {
  const filePath = resolve(cwd, flags.pathArg ?? "");
  const target = resolveAnalyzeTarget(filePath, cwd);
  const explanation = explainFile(filePath, {
    projectRoot: target.projectRoot,
    framework: flags.framework,
  });
  const stdout =
    flags.format === "json"
      ? toJson(explanation)
      : formatExplainText(explanation);
  return { stdout, stderr: "", exitCode: 0 };
}

function runGraph(flags: ParsedCli, cwd: string): RunResult {
  const target = resolveAnalyzeTarget(flags.pathArg, cwd);
  const includePrefixes = prefixForTarget(
    target.projectRoot,
    target.targetPath,
  );
  const gitFiles = gitIncludeFiles(flags, cwd, target.projectRoot);
  const includeFiles = intersect(target.includeFiles, gitFiles);
  const graph = buildBoundaryGraph({
    projectRoot: target.projectRoot,
    framework: flags.framework,
    includeFiles,
    includePrefixes: includePrefixes ? [includePrefixes] : undefined,
  });
  const stdout =
    flags.format === "json" ? toJson(graph) : formatGraphText(graph);
  return { stdout, stderr: "", exitCode: 0 };
}

export function runCli(argv: string[], cwd: string, stdin = ""): RunResult {
  try {
    const flags = parseCli(argv);
    const workingCwd = flags.cwdFlag ? resolve(cwd, flags.cwdFlag) : cwd;
    if (flags.help) return { stdout: helpText(), stderr: "", exitCode: 0 };
    if (flags.version)
      return { stdout: `${cliVersion()}\n`, stderr: "", exitCode: 0 };
    if (flags.command === "check") return runCheck(flags, workingCwd);
    if (flags.command === "explain") return runExplain(flags, workingCwd);
    if (flags.command === "graph") return runGraph(flags, workingCwd);
    if (flags.command === "hook") return runHook(flags, workingCwd, stdin);
    return runInitHooks(flags, workingCwd);
  } catch (error) {
    if (error instanceof UsageError) {
      return { stdout: "", stderr: `${error.message}\n`, exitCode: 2 };
    }
    if (error instanceof AnalyzerError) {
      return { stdout: "", stderr: `${error.message}\n`, exitCode: 2 };
    }
    const message = error instanceof Error ? error.message : String(error);
    return { stdout: "", stderr: `${message}\n`, exitCode: 2 };
  }
}
