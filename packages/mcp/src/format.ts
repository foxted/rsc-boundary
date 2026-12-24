import type {
  CheckBoundariesResult,
  ExplainFileResult,
  GetBoundaryGraphResult,
} from "./run";

export function formatCheckText(result: CheckBoundariesResult): string {
  const { summary, diagnostics, framework, filesAnalyzed } = result;
  const lines = [
    `rsc-boundary  ${framework}  ${filesAnalyzed} files  ${summary.total} finding${summary.total === 1 ? "" : "s"}  ${summary.error} error${summary.error === 1 ? "" : "s"}, ${summary.warning} warning${summary.warning === 1 ? "" : "s"}`,
  ];
  if (diagnostics.length === 0) {
    lines.push("ok");
    return lines.join("\n");
  }
  for (const item of diagnostics) {
    lines.push(
      `${item.file}:${item.line}:${item.column}  ${item.severity}  ${item.rule}`,
    );
    lines.push(`  ${item.message}`);
    if (item.chain && item.chain.length > 0) {
      lines.push(`  chain: ${item.chain.join(" -> ")}`);
    }
    lines.push(`  fix: ${item.fix}`);
  }
  return lines.join("\n");
}

export function formatExplainText(result: ExplainFileResult): string {
  const lines = [
    result.file,
    `kind: ${result.kind}`,
    `directive: ${result.directive ?? "(none)"}`,
    `reason: ${result.reason}`,
  ];
  if (result.clientChains.length > 0) {
    lines.push("client chains:");
    for (const chain of result.clientChains) {
      lines.push(`  ${chain.join(" -> ")}`);
    }
  }
  if (result.importedBy.length > 0) {
    lines.push(`imported by: ${result.importedBy.join(", ")}`);
  }
  if (result.imports.length > 0) {
    lines.push(`imports: ${result.imports.join(", ")}`);
  }
  const errorCount = result.diagnostics.filter(
    (item) => item.severity === "error",
  ).length;
  const warningCount = result.diagnostics.length - errorCount;
  lines.push(
    `diagnostics: ${result.diagnostics.length} (${errorCount} error${errorCount === 1 ? "" : "s"}, ${warningCount} warning${warningCount === 1 ? "" : "s"})`,
  );
  return lines.join("\n");
}

export function formatGraphText(result: GetBoundaryGraphResult): string {
  const { summary, framework, clientEntryPoints } = result;
  const lines = [
    `rsc-boundary graph  ${framework}  ${summary.nodeCount} nodes  ${summary.edgeCount} edges  ${summary.clientEntryCount} client entries`,
    `by kind: server=${summary.byKind.server} client-entry=${summary.byKind["client-entry"]} client-inherited=${summary.byKind["client-inherited"]} shared=${summary.byKind.shared}`,
  ];
  if (summary.truncated) {
    lines.push(
      `truncated: returned ${summary.returnedNodes} of ${summary.nodeCount} nodes`,
    );
  }
  if (clientEntryPoints.length > 0) {
    lines.push(`client entries: ${clientEntryPoints.join(", ")}`);
  }
  return lines.join("\n");
}
