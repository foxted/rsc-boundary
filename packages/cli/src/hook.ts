import {
  analyzeProject,
  findProjectRoot,
  type AnalysisResult,
} from "@rsc-boundary/analyzer";
import { shouldFail } from "./format";
import { changedFiles } from "./git";
import {
  findingsForFiles,
  formatHookFeedback,
  hookStdout,
  summarizeFindings,
} from "./hook-output";
import {
  extractEditedFiles,
  filterSourceFiles,
  isStopHookActive,
  resolveHookCwd,
} from "./hook-payload";
import { parseJsonObject } from "./json-util";
import type { ParsedCli } from "./parse-args";
import { toProjectRelative } from "./path-util";
import type { RunResult } from "./run";

function silent(): RunResult {
  return { stdout: "", stderr: "", exitCode: 0 };
}

function hookError(message: string): RunResult {
  return { stdout: "", stderr: `rsc-boundary hook: ${message}\n`, exitCode: 0 };
}

function withFilteredFindings(
  result: AnalysisResult,
  findings: AnalysisResult["findings"],
): AnalysisResult {
  return {
    ...result,
    findings,
    summary: summarizeFindings(findings),
  };
}

function analyzeScoped(
  projectRoot: string,
  relFiles: string[],
  flags: ParsedCli,
): AnalysisResult | null {
  if (relFiles.length === 0) return null;
  const result = analyzeProject({
    projectRoot,
    framework: flags.framework,
  });
  return withFilteredFindings(
    result,
    findingsForFiles(result.findings, relFiles),
  );
}

function emit(flags: ParsedCli, result: AnalysisResult): RunResult {
  if (result.findings.length === 0) return silent();
  const text = formatHookFeedback(result);
  const block =
    flags.block &&
    (flags.hookTarget === "claude-post-tool" ||
      flags.hookTarget === "claude-stop") &&
    shouldFail(result, flags.failOn);
  return {
    stdout: hookStdout(flags.hookTarget, text, block),
    stderr: "",
    exitCode: 0,
  };
}

function relativeSourceIds(projectRoot: string, absFiles: string[]): string[] {
  return [
    ...new Set(
      absFiles
        .map((file) => toProjectRelative(projectRoot, file))
        .filter((file) => file.length > 0 && !file.startsWith("../")),
    ),
  ];
}

function workingDir(
  flags: ParsedCli,
  cwd: string,
  payload: Record<string, unknown>,
): string {
  if (flags.cwdFlag) return cwd;
  return resolveHookCwd(payload, cwd);
}

function runPostEdit(
  flags: ParsedCli,
  cwd: string,
  payload: Record<string, unknown>,
): RunResult {
  const hookCwd = workingDir(flags, cwd, payload);
  const projectRoot = findProjectRoot(hookCwd);
  const absFiles = filterSourceFiles(
    extractEditedFiles(payload),
    hookCwd,
    projectRoot,
  );
  const analyzed = analyzeScoped(
    projectRoot,
    relativeSourceIds(projectRoot, absFiles),
    flags,
  );
  if (!analyzed) return silent();
  return emit(flags, analyzed);
}

function runStop(
  flags: ParsedCli,
  cwd: string,
  payload: Record<string, unknown>,
): RunResult {
  if (isStopHookActive(payload)) return silent();
  const hookCwd = workingDir(flags, cwd, payload);
  const projectRoot = findProjectRoot(hookCwd);
  const absFiles = filterSourceFiles(
    changedFiles(hookCwd),
    hookCwd,
    projectRoot,
  );
  const analyzed = analyzeScoped(
    projectRoot,
    relativeSourceIds(projectRoot, absFiles),
    flags,
  );
  if (!analyzed) return silent();
  return emit(flags, analyzed);
}

export function runHook(
  flags: ParsedCli,
  cwd: string,
  stdin: string,
): RunResult {
  try {
    const parsed = parseJsonObject(stdin);
    if (!parsed.ok) {
      if (parsed.empty) return silent();
      return hookError("ignored malformed stdin");
    }
    const target = flags.hookTarget;
    if (target === "claude-post-tool" || target === "cursor-after-edit") {
      return runPostEdit(flags, cwd, parsed.value);
    }
    return runStop(flags, cwd, parsed.value);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return hookError(message);
  }
}
