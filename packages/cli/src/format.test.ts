import { describe, expect, it } from "vitest";
import type { AnalysisResult } from "@rsc-boundary/analyzer";
import { formatFindingsText, formatSarif, shouldFail, toJson } from "./format";

const sample: AnalysisResult = {
  version: 1,
  framework: "next",
  projectRoot: "/tmp/app",
  filesAnalyzed: 3,
  findings: [
    {
      ruleId: "missing-use-client",
      severity: "error",
      message: "needs use client",
      file: "app/button.tsx",
      line: 4,
      column: 3,
      endLine: 4,
      endColumn: 12,
      chain: ["app/page.tsx", "app/button.tsx"],
      fixHint: "Add 'use client'.",
    },
    {
      ruleId: "unnecessary-use-client",
      severity: "warning",
      message: "no client features",
      file: "app/static.tsx",
      line: 1,
      column: 1,
      endLine: 1,
      endColumn: 13,
      fixHint: "Remove 'use client'.",
    },
  ],
  summary: { error: 1, warning: 1 },
};

describe("formatters", () => {
  it("text output is concise and includes rule, location, chain, and fix", () => {
    const text = formatFindingsText(sample);
    expect(text).toContain("app/button.tsx:4:3  error  missing-use-client");
    expect(text).toContain("chain: app/page.tsx -> app/button.tsx");
    expect(text).toContain("fix: Add 'use client'.");
    expect(text).toContain("1 error, 1 warning");
  });

  it("json is deterministic", () => {
    const json = toJson(sample);
    expect(JSON.parse(json)).toEqual(sample);
  });

  it("sarif 2.1.0 includes rules and result locations", () => {
    const sarif = JSON.parse(formatSarif(sample, "0.1.0")) as {
      version: string;
      runs: Array<{
        tool: { driver: { name: string; rules: Array<{ id: string }> } };
        results: Array<{
          ruleId: string;
          level: string;
          locations: Array<{
            physicalLocation: {
              artifactLocation: { uri: string };
              region: { startLine: number; startColumn: number };
            };
          }>;
        }>;
      }>;
    };
    expect(sarif.version).toBe("2.1.0");
    expect(sarif.runs[0]?.tool.driver.name).toBe("rsc-boundary");
    const ids = sarif.runs[0]?.tool.driver.rules.map((r) => r.id) ?? [];
    expect(ids).toContain("missing-use-client");
    expect(sarif.runs[0]?.results[0]?.ruleId).toBe("missing-use-client");
    expect(sarif.runs[0]?.results[0]?.level).toBe("error");
    expect(
      sarif.runs[0]?.results[0]?.locations[0]?.physicalLocation.artifactLocation
        .uri,
    ).toBe("app/button.tsx");
    expect(
      sarif.runs[0]?.results[0]?.locations[0]?.physicalLocation.region
        .startLine,
    ).toBe(4);
  });

  it("shouldFail respects --fail-on", () => {
    expect(shouldFail(sample, "error")).toBe(true);
    expect(shouldFail(sample, "warning")).toBe(true);
    const warningsOnly = {
      ...sample,
      findings: sample.findings.slice(1),
      summary: { error: 0, warning: 1 },
    };
    expect(shouldFail(warningsOnly, "error")).toBe(false);
    expect(shouldFail(warningsOnly, "warning")).toBe(true);
    const clean = {
      ...sample,
      findings: [],
      summary: { error: 0, warning: 0 },
    };
    expect(shouldFail(clean, "warning")).toBe(false);
  });
});
