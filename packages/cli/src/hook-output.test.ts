import { describe, expect, it } from "vitest";
import type { Finding } from "@rsc-boundary/analyzer";
import {
  findingsForFiles,
  formatHookFeedback,
  hookStdout,
  summarizeFindings,
} from "./hook-output";

const errorFinding: Finding = {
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
};

const warningFinding: Finding = {
  ruleId: "unnecessary-use-client",
  severity: "warning",
  message: "no client features",
  file: "app/static.tsx",
  line: 1,
  column: 1,
  endLine: 1,
  endColumn: 13,
  fixHint: "Remove 'use client'.",
};

describe("hook output helpers", () => {
  it("keeps findings on the edited file and chain regressions", () => {
    const findings = [errorFinding, warningFinding];
    expect(
      findingsForFiles(findings, ["app/button.tsx"]).map((f) => f.file),
    ).toEqual(["app/button.tsx"]);
    expect(
      findingsForFiles(findings, ["app/page.tsx"]).map((f) => f.ruleId),
    ).toEqual(["missing-use-client"]);
    expect(summarizeFindings(findings)).toEqual({ error: 1, warning: 1 });
  });

  it("formats Claude and Cursor JSON payloads", () => {
    const text = formatHookFeedback({
      version: 1,
      framework: "next",
      projectRoot: "/tmp/app",
      filesAnalyzed: 2,
      findings: [errorFinding],
      summary: { error: 1, warning: 0 },
    });
    expect(text).toContain("1 error");
    expect(text).toContain("app/button.tsx:4:3 error missing-use-client");
    expect(text).toContain("Fix: Add 'use client'.");

    expect(JSON.parse(hookStdout("claude-post-tool", text, false))).toEqual({
      hookSpecificOutput: {
        hookEventName: "PostToolUse",
        additionalContext: text,
      },
    });
    expect(JSON.parse(hookStdout("claude-stop", text, true))).toEqual({
      decision: "block",
      reason: text,
    });
    expect(JSON.parse(hookStdout("cursor-after-edit", text, false))).toEqual({
      additional_context: text,
    });
    expect(JSON.parse(hookStdout("cursor-stop", text, false))).toEqual({
      followup_message: text,
    });
  });
});
