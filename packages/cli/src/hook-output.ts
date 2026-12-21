import type { AnalysisResult, Finding } from "@rsc-boundary/analyzer";
import type { HookTarget } from "./parse-args";
import { compactJson } from "./json-util";

const MAX_FEEDBACK_CHARS = 8000;

export function summarizeFindings(
  findings: Finding[],
): AnalysisResult["summary"] {
  let error = 0;
  let warning = 0;
  for (const finding of findings) {
    if (finding.severity === "error") error += 1;
    else warning += 1;
  }
  return { error, warning };
}

export function findingsForFiles(
  findings: Finding[],
  files: string[],
): Finding[] {
  if (files.length === 0) return [];
  const set = new Set(files);
  return findings.filter((finding) => {
    if (set.has(finding.file)) return true;
    return Boolean(finding.chain?.some((step) => set.has(step)));
  });
}

export function formatHookFeedback(result: AnalysisResult): string {
  const { summary, findings } = result;
  const lines = [
    `RSC Boundary found ${summary.error} error${summary.error === 1 ? "" : "s"} and ${summary.warning} warning${summary.warning === 1 ? "" : "s"}.`,
  ];
  for (const finding of findings) {
    lines.push("");
    lines.push(
      `${finding.file}:${finding.line}:${finding.column} ${finding.severity} ${finding.ruleId}`,
    );
    lines.push(finding.message);
    lines.push(`Fix: ${finding.fixHint}`);
    if (finding.chain && finding.chain.length > 0) {
      lines.push(`Chain: ${finding.chain.join(" -> ")}`);
    }
  }
  const text = lines.join("\n");
  if (text.length <= MAX_FEEDBACK_CHARS) return text;
  return `${text.slice(0, MAX_FEEDBACK_CHARS)}\n... truncated.`;
}

export function hookStdout(
  target: HookTarget,
  text: string,
  block: boolean,
): string {
  if (target === "claude-post-tool") {
    const hookSpecificOutput = {
      hookEventName: "PostToolUse",
      additionalContext: text,
    };
    if (block) {
      return compactJson({
        decision: "block",
        reason: text,
        hookSpecificOutput,
      });
    }
    return compactJson({ hookSpecificOutput });
  }
  if (target === "claude-stop") {
    if (block) {
      return compactJson({ decision: "block", reason: text });
    }
    return compactJson({
      hookSpecificOutput: {
        hookEventName: "Stop",
        additionalContext: text,
      },
    });
  }
  if (target === "cursor-after-edit") {
    return compactJson({ additional_context: text });
  }
  return compactJson({ followup_message: text });
}
