import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_HOOK_BIN } from "./init-hooks";
import { runCli } from "./run";

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function tmpProject(): string {
  const dir = mkdtempSync(join(tmpdir(), "rsc-boundary-init-hooks-"));
  temps.push(dir);
  return dir;
}

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
}

describe("init-hooks", () => {
  it("writes Claude and Cursor configs on a fresh project", () => {
    const dir = tmpProject();
    const result = runCli(["init-hooks"], dir);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Wrote .claude/settings.json");
    expect(result.stdout).toContain("Wrote .cursor/hooks.json");

    const claude = readJson(join(dir, ".claude", "settings.json"));
    const claudeHooks = claude.hooks as {
      PostToolUse: Array<{
        matcher: string;
        hooks: Array<{ type: string; command: string }>;
      }>;
      Stop: Array<{ hooks: Array<{ command: string }> }>;
    };
    expect(claudeHooks.PostToolUse[0]?.matcher).toBe("Edit|Write|MultiEdit");
    expect(claudeHooks.PostToolUse[0]?.hooks[0]?.type).toBe("command");
    expect(claudeHooks.PostToolUse[0]?.hooks[0]?.command).toBe(
      `${DEFAULT_HOOK_BIN} hook claude-post-tool`,
    );
    expect(claudeHooks.Stop[0]?.hooks[0]?.command).toBe(
      `${DEFAULT_HOOK_BIN} hook claude-stop`,
    );

    const cursor = readJson(join(dir, ".cursor", "hooks.json"));
    expect(cursor.version).toBe(1);
    const cursorHooks = cursor.hooks as {
      afterFileEdit: Array<{ command: string }>;
      stop: Array<{ command: string }>;
    };
    expect(cursorHooks.afterFileEdit[0]?.command).toBe(
      `${DEFAULT_HOOK_BIN} hook cursor-after-edit`,
    );
    expect(cursorHooks.stop[0]?.command).toBe(
      `${DEFAULT_HOOK_BIN} hook cursor-stop`,
    );
  });

  it("merges into existing configs without clobbering other hooks", () => {
    const dir = tmpProject();
    mkdirSync(join(dir, ".claude"), { recursive: true });
    mkdirSync(join(dir, ".cursor"), { recursive: true });
    writeFileSync(
      join(dir, ".claude", "settings.json"),
      JSON.stringify(
        {
          permissions: { allow: ["Bash(git *)"] },
          hooks: {
            PreToolUse: [
              {
                matcher: "Bash",
                hooks: [{ type: "command", command: "echo pre" }],
              },
            ],
            PostToolUse: [
              {
                matcher: "Bash",
                hooks: [{ type: "command", command: "echo post" }],
              },
            ],
          },
        },
        null,
        2,
      ) + "\n",
    );
    writeFileSync(
      join(dir, ".cursor", "hooks.json"),
      JSON.stringify(
        {
          version: 1,
          hooks: {
            beforeShellExecution: [{ command: "./audit.sh" }],
            afterFileEdit: [{ command: "./format.sh" }],
          },
        },
        null,
        2,
      ) + "\n",
    );

    const result = runCli(["init-hooks"], dir);
    expect(result.exitCode).toBe(0);

    const claude = readJson(join(dir, ".claude", "settings.json"));
    expect(claude.permissions).toEqual({ allow: ["Bash(git *)"] });
    const claudeHooks = claude.hooks as {
      PreToolUse: unknown[];
      PostToolUse: Array<{ matcher: string; hooks: unknown[] }>;
      Stop: unknown[];
    };
    expect(claudeHooks.PreToolUse).toHaveLength(1);
    expect(claudeHooks.PostToolUse).toHaveLength(2);
    expect(claudeHooks.PostToolUse[0]?.matcher).toBe("Bash");
    expect(claudeHooks.PostToolUse[1]?.matcher).toBe("Edit|Write|MultiEdit");
    expect(claudeHooks.Stop).toHaveLength(1);

    const cursor = readJson(join(dir, ".cursor", "hooks.json"));
    const cursorHooks = cursor.hooks as {
      beforeShellExecution: unknown[];
      afterFileEdit: Array<{ command: string }>;
      stop: unknown[];
    };
    expect(cursorHooks.beforeShellExecution).toHaveLength(1);
    expect(cursorHooks.afterFileEdit.map((h) => h.command)).toEqual([
      "./format.sh",
      `${DEFAULT_HOOK_BIN} hook cursor-after-edit`,
    ]);
    expect(cursorHooks.stop).toHaveLength(1);
  });

  it("is idempotent on a second run", () => {
    const dir = tmpProject();
    runCli(["init-hooks"], dir);
    const claudeFirst = readFileSync(
      join(dir, ".claude", "settings.json"),
      "utf8",
    );
    const cursorFirst = readFileSync(
      join(dir, ".cursor", "hooks.json"),
      "utf8",
    );
    const second = runCli(["init-hooks"], dir);
    expect(second.exitCode).toBe(0);
    expect(second.stdout).toContain("already has rsc-boundary hooks");
    expect(readFileSync(join(dir, ".claude", "settings.json"), "utf8")).toBe(
      claudeFirst,
    );
    expect(readFileSync(join(dir, ".cursor", "hooks.json"), "utf8")).toBe(
      cursorFirst,
    );

    const claude = readJson(join(dir, ".claude", "settings.json"));
    const post = (
      claude.hooks as { PostToolUse: unknown[] }
    ).PostToolUse.filter(Boolean);
    expect(post).toHaveLength(1);
  });

  it("prints JSON and writes nothing with --dry-run", () => {
    const dir = tmpProject();
    const result = runCli(["init-hooks", "--dry-run"], dir);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Would write .claude/settings.json");
    expect(result.stdout).toContain("Would write .cursor/hooks.json");
    expect(result.stdout).toContain("claude-post-tool");
    expect(result.stdout).toContain("cursor-after-edit");
    expect(() => readFileSync(join(dir, ".claude", "settings.json"))).toThrow();
    expect(() => readFileSync(join(dir, ".cursor", "hooks.json"))).toThrow();
  });

  it("respects --agent claude and --agent cursor", () => {
    const dir = tmpProject();
    const claudeOnly = runCli(["init-hooks", "--agent", "claude"], dir);
    expect(claudeOnly.stdout).toContain("Wrote .claude/settings.json");
    expect(claudeOnly.stdout).not.toContain(".cursor/hooks.json");
    expect(() => readFileSync(join(dir, ".cursor", "hooks.json"))).toThrow();

    const cursorDir = tmpProject();
    const cursorOnly = runCli(["init-hooks", "--agent", "cursor"], cursorDir);
    expect(cursorOnly.stdout).toContain("Wrote .cursor/hooks.json");
    expect(cursorOnly.stdout).not.toContain(".claude/settings.json");
    expect(() =>
      readFileSync(join(cursorDir, ".claude", "settings.json")),
    ).toThrow();
  });

  it("respects --mode post-edit and --command", () => {
    const dir = tmpProject();
    const result = runCli(
      [
        "init-hooks",
        "--mode",
        "post-edit",
        "--command",
        "pnpm exec rsc-boundary",
      ],
      dir,
    );
    expect(result.exitCode).toBe(0);
    const claude = readJson(join(dir, ".claude", "settings.json"));
    const hooks = claude.hooks as {
      PostToolUse: Array<{ hooks: Array<{ command: string }> }>;
      Stop?: unknown;
    };
    expect(hooks.PostToolUse[0]?.hooks[0]?.command).toBe(
      "pnpm exec rsc-boundary hook claude-post-tool",
    );
    expect(hooks.Stop).toBeUndefined();

    const cursor = readJson(join(dir, ".cursor", "hooks.json"));
    const cursorHooks = cursor.hooks as {
      afterFileEdit: unknown[];
      stop?: unknown;
    };
    expect(cursorHooks.afterFileEdit).toHaveLength(1);
    expect(cursorHooks.stop).toBeUndefined();
  });

  it("rejects a --command with control characters", () => {
    const dir = tmpProject();
    const result = runCli(
      ["init-hooks", "--command", "npx rsc-boundary\nrm -rf /"],
      dir,
    );
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toMatch(/control characters/);
  });
});
