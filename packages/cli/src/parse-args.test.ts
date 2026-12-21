import { describe, expect, it } from "vitest";
import { parseCli, UsageError } from "./parse-args";

describe("parseCli", () => {
  it("parses check defaults", () => {
    const flags = parseCli(["check"]);
    expect(flags.command).toBe("check");
    expect(flags.format).toBe("text");
    expect(flags.framework).toBe("auto");
    expect(flags.failOn).toBe("error");
    expect(flags.changed).toBe(false);
  });

  it("treats --json as format json", () => {
    expect(parseCli(["check", "--json"]).format).toBe("json");
  });

  it("accepts --format sarif", () => {
    expect(parseCli(["check", "--format", "sarif"]).format).toBe("sarif");
  });

  it("parses --changed, --since, --framework, --fail-on", () => {
    const flags = parseCli([
      "check",
      "./app",
      "--changed",
      "--since",
      "origin/main",
      "--framework",
      "start",
      "--fail-on",
      "warning",
    ]);
    expect(flags.pathArg).toBe("./app");
    expect(flags.changed).toBe(true);
    expect(flags.since).toBe("origin/main");
    expect(flags.framework).toBe("start");
    expect(flags.failOn).toBe("warning");
  });

  it("requires a file for explain", () => {
    expect(() => parseCli(["explain"])).toThrow(UsageError);
  });

  it("rejects unknown commands and bad enums", () => {
    expect(() => parseCli(["lint"])).toThrow(/Unknown command/);
    expect(() => parseCli(["check", "--framework", "nuxt"])).toThrow(
      /Invalid --framework/,
    );
    expect(() => parseCli(["check", "--format", "xml"])).toThrow(
      /Invalid --format/,
    );
    expect(() => parseCli(["explain", "a.tsx", "--format", "sarif"])).toThrow(
      /sarif/,
    );
    expect(() => parseCli(["hook"])).toThrow(/hook requires a target/);
    expect(() => parseCli(["hook", "nope"])).toThrow(/Unknown hook target/);
    expect(() => parseCli(["init-hooks", "--agent", "copilot"])).toThrow(
      /Invalid --agent/,
    );
    expect(() => parseCli(["init-hooks", "--mode", "pre-commit"])).toThrow(
      /Invalid --mode/,
    );
  });

  it("parses hook and init-hooks flags", () => {
    const hook = parseCli([
      "hook",
      "cursor-after-edit",
      "--cwd",
      "./app",
      "--framework",
      "next",
      "--fail-on",
      "warning",
      "--block",
    ]);
    expect(hook.command).toBe("hook");
    expect(hook.hookTarget).toBe("cursor-after-edit");
    expect(hook.cwdFlag).toBe("./app");
    expect(hook.framework).toBe("next");
    expect(hook.failOn).toBe("warning");
    expect(hook.block).toBe(true);

    const init = parseCli([
      "init-hooks",
      "--agent",
      "claude",
      "--mode",
      "post-edit",
      "--dry-run",
      "--command",
      "pnpm exec rsc-boundary",
    ]);
    expect(init.command).toBe("init-hooks");
    expect(init.agent).toBe("claude");
    expect(init.hookMode).toBe("post-edit");
    expect(init.dryRun).toBe(true);
    expect(init.binCommand).toBe("pnpm exec rsc-boundary");
  });

  it("returns help and version without requiring a command", () => {
    expect(parseCli(["--help"]).help).toBe(true);
    expect(parseCli(["-v"]).version).toBe(true);
  });
});
