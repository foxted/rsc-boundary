import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { runCli } from "./run";

const analyzerFixtures = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "analyzer",
  "test",
  "fixtures",
);

const nextApp = join(analyzerFixtures, "next-app");
const missingFile = join(nextApp, "components", "missing.tsx");
const okFile = join(nextApp, "components", "ok-client.tsx");
const warningFile = join(nextApp, "components", "unnecessary.tsx");

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function claudePostTool(filePath: string): string {
  return JSON.stringify({
    hook_event_name: "PostToolUse",
    cwd: nextApp,
    tool_name: "Write",
    tool_input: { file_path: filePath, content: "unused" },
    tool_response: { filePath: filePath, type: "update" },
  });
}

function cursorAfterEdit(filePath: string): string {
  return JSON.stringify({
    hook_event_name: "afterFileEdit",
    file_path: filePath,
    edits: [{ old_string: "a", new_string: "b" }],
  });
}

function parseStdout(stdout: string): Record<string, unknown> {
  return JSON.parse(stdout) as Record<string, unknown>;
}

describe("hook claude-post-tool", () => {
  it("exits 0 with no output for a clean client file", () => {
    const result = runCli(
      ["hook", "claude-post-tool", "--framework", "next"],
      nextApp,
      claudePostTool(okFile),
    );
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("");
  });

  it("emits PostToolUse additionalContext for a boundary error", () => {
    const before = readFileSync(missingFile, "utf8");
    const result = runCli(
      ["hook", "claude-post-tool", "--framework", "next"],
      nextApp,
      claudePostTool(missingFile),
    );
    expect(readFileSync(missingFile, "utf8")).toBe(before);
    expect(result.exitCode).toBe(0);
    const body = parseStdout(result.stdout);
    const hookOut = body.hookSpecificOutput as {
      hookEventName: string;
      additionalContext: string;
    };
    expect(hookOut.hookEventName).toBe("PostToolUse");
    expect(hookOut.additionalContext).toContain("missing-use-client");
    expect(hookOut.additionalContext).toContain("components/missing.tsx");
    expect(body.decision).toBeUndefined();
  });

  it("emits decision block when --block and errors exist", () => {
    const result = runCli(
      ["hook", "claude-post-tool", "--framework", "next", "--block"],
      nextApp,
      claudePostTool(missingFile),
    );
    const body = parseStdout(result.stdout);
    expect(body.decision).toBe("block");
    expect(String(body.reason)).toContain("missing-use-client");
  });

  it("does not block on warnings-only with default --fail-on error", () => {
    const result = runCli(
      ["hook", "claude-post-tool", "--framework", "next", "--block"],
      nextApp,
      claudePostTool(warningFile),
    );
    const body = parseStdout(result.stdout);
    expect(body.decision).toBeUndefined();
    const hookOut = body.hookSpecificOutput as { additionalContext: string };
    expect(hookOut.additionalContext).toContain("unnecessary-use-client");
  });

  it("skips non-JS/TS files immediately", () => {
    const result = runCli(
      ["hook", "claude-post-tool"],
      nextApp,
      claudePostTool(join(nextApp, "README.md")),
    );
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("");
    expect(result.stderr).toBe("");
  });

  it("exits 0 on malformed or empty stdin", () => {
    const empty = runCli(["hook", "claude-post-tool"], nextApp, "");
    expect(empty).toEqual({ stdout: "", stderr: "", exitCode: 0 });

    const malformed = runCli(
      ["hook", "claude-post-tool"],
      nextApp,
      "{not-json",
    );
    expect(malformed.exitCode).toBe(0);
    expect(malformed.stdout).toBe("");
    expect(malformed.stderr).toMatch(/malformed stdin/);

    const array = runCli(["hook", "claude-post-tool"], nextApp, "[]");
    expect(array.exitCode).toBe(0);
    expect(array.stdout).toBe("");
  });
});

describe("hook cursor-after-edit", () => {
  it("exits 0 with no output for a clean file", () => {
    const result = runCli(
      ["hook", "cursor-after-edit", "--framework", "next"],
      nextApp,
      cursorAfterEdit(okFile),
    );
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toBe("");
  });

  it("emits Cursor additional_context for a boundary error", () => {
    const result = runCli(
      ["hook", "cursor-after-edit", "--framework", "next"],
      nextApp,
      cursorAfterEdit(missingFile),
    );
    expect(result.exitCode).toBe(0);
    const body = parseStdout(result.stdout);
    expect(body.additional_context).toContain("missing-use-client");
  });

  it("skips non-JS/TS files immediately", () => {
    const result = runCli(
      ["hook", "cursor-after-edit"],
      nextApp,
      cursorAfterEdit(join(nextApp, "notes.css")),
    );
    expect(result).toEqual({ stdout: "", stderr: "", exitCode: 0 });
  });

  it("exits 0 on malformed stdin", () => {
    const result = runCli(["hook", "cursor-after-edit"], nextApp, "nope");
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toMatch(/malformed stdin/);
  });
});

function initGitApp(): string {
  const dir = mkdtempSync(join(tmpdir(), "rsc-boundary-hook-"));
  temps.push(dir);
  mkdirSync(join(dir, "app"), { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: "tmp", dependencies: { next: "16.0.0" } }),
  );
  writeFileSync(
    join(dir, "app", "page.tsx"),
    "export default function Page() { return <div />; }\n",
  );
  execFileSync("git", ["init"], { cwd: dir });
  execFileSync("git", ["config", "user.email", "test@example.com"], {
    cwd: dir,
  });
  execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
  execFileSync("git", ["add", "."], { cwd: dir });
  execFileSync("git", ["commit", "-m", "init"], { cwd: dir });
  return dir;
}

const missingSource = `import { useState } from "react";
export function Missing() {
  const [v, setV] = useState(0);
  return <button onClick={() => setV(v + 1)}>{v}</button>;
}
`;

describe("hook claude-stop", () => {
  it("exits 0 silently when git-changed files are clean", () => {
    const dir = initGitApp();
    const result = runCli(
      ["hook", "claude-stop"],
      dir,
      JSON.stringify({
        hook_event_name: "Stop",
        cwd: dir,
        stop_hook_active: false,
      }),
    );
    expect(result).toEqual({ stdout: "", stderr: "", exitCode: 0 });
  });

  it("emits Stop additionalContext when a changed file has errors", () => {
    const dir = initGitApp();
    writeFileSync(join(dir, "app", "missing.tsx"), missingSource);
    const result = runCli(
      ["hook", "claude-stop", "--framework", "next"],
      dir,
      JSON.stringify({
        hook_event_name: "Stop",
        cwd: dir,
        stop_hook_active: false,
      }),
    );
    expect(result.exitCode).toBe(0);
    const body = parseStdout(result.stdout);
    const hookOut = body.hookSpecificOutput as {
      hookEventName: string;
      additionalContext: string;
    };
    expect(hookOut.hookEventName).toBe("Stop");
    expect(hookOut.additionalContext).toContain("missing-use-client");
  });

  it("exits 0 silently when stop_hook_active is true", () => {
    const dir = initGitApp();
    writeFileSync(join(dir, "app", "missing.tsx"), missingSource);
    const result = runCli(
      ["hook", "claude-stop", "--framework", "next"],
      dir,
      JSON.stringify({
        hook_event_name: "Stop",
        cwd: dir,
        stop_hook_active: true,
      }),
    );
    expect(result).toEqual({ stdout: "", stderr: "", exitCode: 0 });
  });

  it("exits 0 on empty stdin", () => {
    const result = runCli(["hook", "claude-stop"], nextApp, "   ");
    expect(result).toEqual({ stdout: "", stderr: "", exitCode: 0 });
  });
});

describe("hook cursor-stop", () => {
  it("emits followup_message when git-changed files have errors", () => {
    const dir = initGitApp();
    writeFileSync(join(dir, "app", "missing.tsx"), missingSource);
    const result = runCli(
      ["hook", "cursor-stop", "--framework", "next"],
      dir,
      JSON.stringify({
        status: "completed",
        loop_count: 0,
      }),
    );
    expect(result.exitCode).toBe(0);
    const body = parseStdout(result.stdout);
    expect(String(body.followup_message)).toContain("missing-use-client");
  });

  it("exits 0 silently when loop_count is already > 0", () => {
    const dir = initGitApp();
    writeFileSync(join(dir, "app", "missing.tsx"), missingSource);
    const result = runCli(
      ["hook", "cursor-stop", "--framework", "next"],
      dir,
      JSON.stringify({ status: "completed", loop_count: 1 }),
    );
    expect(result).toEqual({ stdout: "", stderr: "", exitCode: 0 });
  });

  it("skips aborted status", () => {
    const dir = initGitApp();
    writeFileSync(join(dir, "app", "missing.tsx"), missingSource);
    const result = runCli(
      ["hook", "cursor-stop"],
      dir,
      JSON.stringify({ status: "aborted", loop_count: 0 }),
    );
    expect(result).toEqual({ stdout: "", stderr: "", exitCode: 0 });
  });

  it("exits 0 on malformed stdin", () => {
    const result = runCli(["hook", "cursor-stop"], nextApp, "{");
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toMatch(/malformed stdin/);
  });
});
