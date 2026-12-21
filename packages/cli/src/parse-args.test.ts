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
  });

  it("returns help and version without requiring a command", () => {
    expect(parseCli(["--help"]).help).toBe(true);
    expect(parseCli(["-v"]).version).toBe(true);
  });
});
