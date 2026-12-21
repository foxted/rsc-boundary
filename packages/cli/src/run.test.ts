import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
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

const temps: string[] = [];

afterEach(() => {
  for (const dir of temps.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("runCli check", () => {
  it("returns findings as text and exit 1 on errors", () => {
    const result = runCli(
      ["check", join(analyzerFixtures, "next-app"), "--framework", "next"],
      process.cwd(),
    );
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain("missing-use-client");
    expect(result.stdout).toContain("components/missing.tsx");
  });

  it("emits JSON with version 1", () => {
    const result = runCli(
      ["check", join(analyzerFixtures, "next-app"), "--json"],
      process.cwd(),
    );
    const body = JSON.parse(result.stdout) as {
      version: number;
      framework: string;
    };
    expect(body.version).toBe(1);
    expect(body.framework).toBe("next");
  });

  it("emits SARIF 2.1.0", () => {
    const result = runCli(
      ["check", join(analyzerFixtures, "start-app"), "--format", "sarif"],
      process.cwd(),
    );
    const body = JSON.parse(result.stdout) as { version: string };
    expect(body.version).toBe("2.1.0");
    expect(result.exitCode).toBe(1);
  });

  it("exits 0 with --fail-on error when only warnings exist in a filtered file", () => {
    const result = runCli(
      [
        "check",
        join(analyzerFixtures, "next-app", "components", "unnecessary.tsx"),
        "--fail-on",
        "error",
      ],
      process.cwd(),
    );
    expect(result.stdout).toContain("unnecessary-use-client");
    expect(result.exitCode).toBe(0);
  });

  it("exits 1 with --fail-on warning for the same file", () => {
    const result = runCli(
      [
        "check",
        join(analyzerFixtures, "next-app", "components", "unnecessary.tsx"),
        "--fail-on",
        "warning",
      ],
      process.cwd(),
    );
    expect(result.exitCode).toBe(1);
  });
});

describe("runCli explain and graph", () => {
  it("explain prints kind and client chain as text and json", () => {
    const file = join(
      analyzerFixtures,
      "next-app",
      "components",
      "inherited-hooks.ts",
    );
    const text = runCli(["explain", file], process.cwd());
    expect(text.exitCode).toBe(0);
    expect(text.stdout).toContain("kind: client-inherited");
    expect(text.stdout).toContain("components/ok-client.tsx");

    const json = runCli(["explain", file, "--json"], process.cwd());
    const body = JSON.parse(json.stdout) as {
      kind: string;
      clientChains: string[][];
    };
    expect(body.kind).toBe("client-inherited");
    expect(body.clientChains.length).toBeGreaterThan(0);
  });

  it("graph lists nodes, edges, and client entries", () => {
    const result = runCli(
      ["graph", join(analyzerFixtures, "start-app"), "--json"],
      process.cwd(),
    );
    expect(result.exitCode).toBe(0);
    const body = JSON.parse(result.stdout) as {
      framework: string;
      nodes: unknown[];
      edges: unknown[];
      clientEntryPoints: string[];
    };
    expect(body.framework).toBe("start");
    expect(body.nodes.length).toBeGreaterThan(0);
    expect(body.clientEntryPoints).toContain("app/components/ok-client.tsx");
  });
});

describe("runCli git filters", () => {
  it("--changed limits findings to modified files", () => {
    const dir = mkdtempSync(join(tmpdir(), "rsc-boundary-git-"));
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
    const missingSource = `import { useState } from "react";
export function Missing() {
  const [v, setV] = useState(0);
  return <button onClick={() => setV(v + 1)}>{v}</button>;
}
`;
    execFileSync("git", ["init"], { cwd: dir });
    execFileSync("git", ["config", "user.email", "test@example.com"], {
      cwd: dir,
    });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
    execFileSync("git", ["add", "."], { cwd: dir });
    execFileSync("git", ["commit", "-m", "init"], { cwd: dir });

    writeFileSync(join(dir, "app", "missing.tsx"), missingSource);

    const changed = runCli(["check", dir, "--changed", "--json"], dir);
    const body = JSON.parse(changed.stdout) as {
      findings: Array<{ file: string; ruleId: string }>;
    };
    expect(body.findings.length).toBeGreaterThan(0);
    expect(body.findings.every((f) => f.file === "app/missing.tsx")).toBe(true);
    expect(body.findings.some((f) => f.ruleId === "missing-use-client")).toBe(
      true,
    );

    execFileSync("git", ["add", "."], { cwd: dir });
    execFileSync("git", ["commit", "-m", "add missing"], { cwd: dir });
    writeFileSync(
      join(dir, "app", "missing.tsx"),
      missingSource.replace("Missing", "Missing2"),
    );

    const since = runCli(["check", dir, "--since", "HEAD", "--json"], dir);
    const sinceBody = JSON.parse(since.stdout) as {
      findings: Array<{ file: string }>;
    };
    expect(sinceBody.findings.length).toBeGreaterThan(0);
    expect(sinceBody.findings.every((f) => f.file === "app/missing.tsx")).toBe(
      true,
    );
  });
});

describe("runCli errors", () => {
  it("exits 2 on usage errors", () => {
    const result = runCli(["nope"], process.cwd());
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toMatch(/Unknown command/);
  });

  it("exits 2 when explain file is missing", () => {
    const result = runCli(
      ["explain", "/tmp/does-not-exist-rsc-boundary.tsx"],
      process.cwd(),
    );
    expect(result.exitCode).toBe(2);
  });
});
