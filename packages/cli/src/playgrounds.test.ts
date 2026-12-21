import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runCli } from "./run";

const repoRoot = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "..",
);

const targets = [
  { name: "playgrounds/next", framework: "next" },
  { name: "playgrounds/start", framework: "start" },
  { name: "apps/web", framework: "next" },
] as const;

describe("CLI against real repo apps", () => {
  for (const target of targets) {
    it(`check ${target.name} does not crash`, () => {
      const result = runCli(
        [
          "check",
          join(repoRoot, target.name),
          "--framework",
          target.framework,
          "--json",
        ],
        repoRoot,
      );
      expect(result.exitCode).toBeLessThan(2);
      expect(result.stderr).toBe("");
      const body = JSON.parse(result.stdout) as {
        version: number;
        framework: string;
        filesAnalyzed: number;
        findings: Array<{
          ruleId: string;
          file: string;
          line: number;
          column: number;
          fixHint: string;
        }>;
      };
      expect(body.version).toBe(1);
      expect(body.framework).toBe(target.framework);
      expect(body.filesAnalyzed).toBeGreaterThan(0);
      for (const finding of body.findings) {
        expect(finding.ruleId).toBeTruthy();
        expect(finding.file).toBeTruthy();
        expect(finding.line).toBeGreaterThan(0);
        expect(finding.column).toBeGreaterThan(0);
        expect(finding.fixHint).toBeTruthy();
      }
    });

    it(`graph ${target.name} does not crash`, () => {
      const result = runCli(
        ["graph", join(repoRoot, target.name), "--json"],
        repoRoot,
      );
      expect(result.exitCode).toBe(0);
      expect(result.stderr).toBe("");
      const body = JSON.parse(result.stdout) as {
        nodes: unknown[];
        edges: unknown[];
        clientEntryPoints: unknown[];
      };
      expect(Array.isArray(body.nodes)).toBe(true);
      expect(Array.isArray(body.edges)).toBe(true);
      expect(Array.isArray(body.clientEntryPoints)).toBe(true);
      expect(body.nodes.length).toBeGreaterThan(0);
    });
  }

  it("explain a playground client file", () => {
    const file = join(
      repoRoot,
      "playgrounds/next/app/components/bookmark-button.tsx",
    );
    const result = runCli(["explain", file, "--json"], repoRoot);
    expect(result.exitCode).toBe(0);
    const body = JSON.parse(result.stdout) as { kind: string };
    expect(body.kind).toBe("client-entry");
  });
});
