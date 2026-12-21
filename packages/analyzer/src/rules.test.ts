import { describe, expect, it } from "vitest";
import { analyzeProject } from "./analyze";
import { fixturePath } from "./fixtures";
import type { Finding, RuleId } from "./types";

function byRule(findings: Finding[], ruleId: RuleId): Finding[] {
  return findings.filter((f) => f.ruleId === ruleId);
}

function filesFor(findings: Finding[], ruleId: RuleId): string[] {
  return byRule(findings, ruleId)
    .map((f) => f.file)
    .sort();
}

describe("Next.js App Router rules", () => {
  const result = analyzeProject({
    projectRoot: fixturePath("next-app"),
    framework: "next",
  });

  it("detects next and returns a stable result shape", () => {
    expect(result.version).toBe(1);
    expect(result.framework).toBe("next");
    expect(result.filesAnalyzed).toBeGreaterThan(0);
    expect(result.summary.error + result.summary.warning).toBe(
      result.findings.length,
    );
    for (const f of result.findings) {
      expect(f.file).toBeTruthy();
      expect(f.line).toBeGreaterThan(0);
      expect(f.column).toBeGreaterThan(0);
      expect(f.fixHint.length).toBeGreaterThan(0);
      expect(["error", "warning"]).toContain(f.severity);
    }
  });

  it("unnecessary-use-client: flags files with no client features", () => {
    expect(filesFor(result.findings, "unnecessary-use-client")).toContain(
      "components/unnecessary.tsx",
    );
  });

  it("unnecessary-use-client: does not flag files that use hooks, events, or class components", () => {
    const files = filesFor(result.findings, "unnecessary-use-client");
    expect(files).not.toContain("components/ok-client.tsx");
    expect(files).not.toContain("components/class-comp.tsx");
    expect(files).not.toContain("components/browser-only.tsx");
    expect(files).not.toContain("app/error.tsx");
  });

  it("client-boundary-too-high: flags use client on page.tsx", () => {
    expect(filesFor(result.findings, "client-boundary-too-high")).toEqual([
      "app/client-route/page.tsx",
    ]);
  });

  it("client-boundary-too-high: does not flag Next.js error.tsx", () => {
    expect(filesFor(result.findings, "client-boundary-too-high")).not.toContain(
      "app/error.tsx",
    );
  });

  it("server-import-in-client: flags server-only, Node built-ins, and secrets", () => {
    const files = filesFor(result.findings, "server-import-in-client");
    expect(files).toContain("components/server-only-import.ts");
    expect(files).toContain("components/uses-fs.ts");
    expect(files).toContain("components/uses-node-prefix.ts");
    expect(files).toContain("components/env-leak.tsx");
  });

  it("server-import-in-client: allows NEXT_PUBLIC_* and NODE_ENV, and server route handlers", () => {
    const files = filesFor(result.findings, "server-import-in-client");
    expect(files).not.toContain("components/env-ok.tsx");
    expect(files).not.toContain("app/api/hello/route.ts");
  });

  it("non-serializable-prop: flags inline functions, Date, Map, and RegExp", () => {
    const files = filesFor(result.findings, "non-serializable-prop");
    expect(files).toContain("components/pass-fn-server.tsx");
    expect(files).toContain("components/pass-date-server.tsx");
    expect(files).toContain("components/pass-map-server.tsx");
    expect(files).toContain("components/pass-regexp-server.tsx");
    expect(files).toContain("components/pass-fn-from-barrel.tsx");
  });

  it("non-serializable-prop: allows serializable props and Server Actions", () => {
    const files = filesFor(result.findings, "non-serializable-prop");
    expect(files).not.toContain("components/pass-ok.tsx");
    expect(files).not.toContain("components/pass-action-ok.tsx");
    expect(files).not.toContain("app/page.tsx");
  });

  it("missing-use-client: flags server modules that use hooks or browser globals", () => {
    const files = filesFor(result.findings, "missing-use-client");
    expect(files).toContain("components/missing.tsx");
    expect(files).toContain("components/server-window.tsx");
  });

  it("missing-use-client: does not flag client-inherited modules", () => {
    expect(filesFor(result.findings, "missing-use-client")).not.toContain(
      "components/inherited-hooks.ts",
    );
  });
});

describe("TanStack Start rules", () => {
  const result = analyzeProject({
    projectRoot: fixturePath("start-app"),
    framework: "start",
  });

  it("detects start", () => {
    expect(result.framework).toBe("start");
    expect(result.filesAnalyzed).toBeGreaterThan(0);
  });

  it("unnecessary-use-client: positive and negative", () => {
    const files = filesFor(result.findings, "unnecessary-use-client");
    expect(files).toContain("app/components/unnecessary.tsx");
    expect(files).not.toContain("app/components/ok-client.tsx");
  });

  it("client-boundary-too-high: flags Start route files", () => {
    expect(filesFor(result.findings, "client-boundary-too-high")).toContain(
      "app/routes/client.tsx",
    );
    expect(filesFor(result.findings, "client-boundary-too-high")).not.toContain(
      "app/routes/index.tsx",
    );
  });

  it("server-import-in-client: Node builtin and secret env", () => {
    const files = filesFor(result.findings, "server-import-in-client");
    expect(files).toContain("app/components/node-in-client.ts");
    expect(files).toContain("app/components/env-leak.tsx");
    expect(files).not.toContain("app/components/env-ok.tsx");
  });

  it("non-serializable-prop: flags callbacks, allows createServerFn", () => {
    const files = filesFor(result.findings, "non-serializable-prop");
    expect(files).toContain("app/components/pass-fn-server.tsx");
    expect(files).not.toContain("app/components/pass-action-ok.tsx");
  });

  it("missing-use-client: flags Start server files using hooks", () => {
    expect(filesFor(result.findings, "missing-use-client")).toContain(
      "app/components/missing.tsx",
    );
  });
});
