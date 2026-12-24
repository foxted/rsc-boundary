import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { AnalyzerError } from "@rsc-boundary/analyzer";
import { toPosix } from "./path-util";

function git(args: string[], cwd: string): string {
  try {
    return execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const err = error as { stderr?: string; message?: string };
    const detail = (err.stderr ?? err.message ?? String(error)).trim();
    throw new AnalyzerError(`git ${args.join(" ")} failed: ${detail}`);
  }
}

export function gitRoot(cwd: string): string {
  return git(["rev-parse", "--show-toplevel"], cwd).trim();
}

function parsePorcelain(output: string): string[] {
  const files: string[] = [];
  for (const line of output.split("\n")) {
    if (!line) continue;
    const rest = line.slice(3);
    const dest = rest.includes(" -> ") ? rest.split(" -> ").at(-1) : rest;
    if (dest) files.push(dest);
  }
  return files;
}

export function assertSafeGitRef(ref: string): void {
  if (ref.length === 0) {
    throw new AnalyzerError("git ref must not be empty");
  }
  if (ref.startsWith("-") || ref.includes("\0") || ref.includes(" ")) {
    throw new AnalyzerError(`Invalid git ref: ${ref}`);
  }
}

export function changedFiles(cwd: string): string[] {
  const root = gitRoot(cwd);
  const porcelain = git(["status", "--porcelain", "-uall"], root);
  return [...new Set(parsePorcelain(porcelain))]
    .map((file) => toPosix(resolve(root, file)))
    .sort();
}

export function filesSince(cwd: string, ref: string): string[] {
  assertSafeGitRef(ref);
  const root = gitRoot(cwd);
  const output = git(["diff", "--name-only", "--diff-filter=ACMR", ref], root);
  return [...new Set(output.split("\n").filter(Boolean))]
    .map((file) => toPosix(resolve(root, file)))
    .sort();
}
