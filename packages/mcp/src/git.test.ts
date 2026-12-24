import { describe, expect, it } from "vitest";
import { AnalyzerError } from "@rsc-boundary/analyzer";
import { assertSafeGitRef } from "./git";

describe("assertSafeGitRef", () => {
  it("accepts typical refs", () => {
    expect(() => assertSafeGitRef("HEAD")).not.toThrow();
    expect(() => assertSafeGitRef("origin/main")).not.toThrow();
    expect(() => assertSafeGitRef("abc1234")).not.toThrow();
  });

  it("rejects empty, option-like, and spaced values", () => {
    expect(() => assertSafeGitRef("")).toThrow(AnalyzerError);
    expect(() => assertSafeGitRef("--all")).toThrow(AnalyzerError);
    expect(() => assertSafeGitRef("origin main")).toThrow(AnalyzerError);
  });
});
