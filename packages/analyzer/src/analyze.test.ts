import { describe, expect, it } from "vitest";
import { analyzeProject } from "./analyze";
import { fixturePath } from "./fixtures";

describe("analyzeProject filters", () => {
  it("includeFiles limits findings to those paths", () => {
    const result = analyzeProject({
      projectRoot: fixturePath("next-app"),
      framework: "next",
      includeFiles: ["components/missing.tsx"],
    });
    expect(result.findings.length).toBeGreaterThan(0);
    expect(
      result.findings.every((f) => f.file === "components/missing.tsx"),
    ).toBe(true);
  });

  it("includePrefixes limits findings to a directory", () => {
    const result = analyzeProject({
      projectRoot: fixturePath("next-app"),
      framework: "next",
      includePrefixes: ["app/client-route"],
    });
    expect(
      result.findings.every((f) => f.file.startsWith("app/client-route/")),
    ).toBe(true);
    expect(
      result.findings.some((f) => f.ruleId === "client-boundary-too-high"),
    ).toBe(true);
  });
});
