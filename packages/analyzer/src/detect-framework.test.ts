import { describe, expect, it } from "vitest";
import { detectFrameworkFromDir, resolveFramework } from "./detect-framework";
import { fixturePath } from "./fixtures";
import { AnalyzerError } from "./types";

describe("detectFramework", () => {
  it("detects Next.js from package.json", () => {
    expect(detectFrameworkFromDir(fixturePath("next-app"))).toBe("next");
  });

  it("detects TanStack Start from package.json", () => {
    expect(detectFrameworkFromDir(fixturePath("start-app"))).toBe("start");
  });

  it("honors an explicit framework override", () => {
    expect(resolveFramework(fixturePath("next-app"), "start")).toBe("start");
    expect(resolveFramework(fixturePath("start-app"), "next")).toBe("next");
  });

  it("throws when auto-detect fails", () => {
    expect(() => resolveFramework(process.cwd(), "auto")).toThrow(
      AnalyzerError,
    );
  });
});
