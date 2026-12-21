import type {
  AnalysisResult,
  BoundaryGraph,
  FileExplanation,
  Finding,
  RuleDefinition,
} from "@rsc-boundary/analyzer";
import { RULES } from "@rsc-boundary/analyzer";

export function formatFindingsText(result: AnalysisResult): string {
  const lines: string[] = [];
  const { summary, findings, framework, filesAnalyzed } = result;
  const total = findings.length;
  lines.push(
    `rsc-boundary  ${framework}  ${filesAnalyzed} files  ${total} finding${total === 1 ? "" : "s"}`,
  );
  if (total === 0) {
    lines.push("ok");
    return lines.join("\n") + "\n";
  }
  lines.push("");
  for (const f of findings) {
    lines.push(`${f.file}:${f.line}:${f.column}  ${f.severity}  ${f.ruleId}`);
    lines.push(`  ${f.message}`);
    if (f.chain && f.chain.length > 0) {
      lines.push(`  chain: ${f.chain.join(" -> ")}`);
    }
    lines.push(`  fix: ${f.fixHint}`);
    lines.push("");
  }
  lines.push(
    `${summary.error} error${summary.error === 1 ? "" : "s"}, ${summary.warning} warning${summary.warning === 1 ? "" : "s"}`,
  );
  return lines.join("\n") + "\n";
}

export function formatExplainText(explanation: FileExplanation): string {
  const lines = [
    `${explanation.file}`,
    `kind: ${explanation.kind}`,
    `directive: ${explanation.directive ?? "(none)"}`,
    `reason: ${explanation.reason}`,
  ];
  if (explanation.clientChains.length > 0) {
    lines.push("client chains:");
    for (const chain of explanation.clientChains) {
      lines.push(`  ${chain.join(" -> ")}`);
    }
  }
  if (explanation.importedBy.length > 0) {
    lines.push(`imported by: ${explanation.importedBy.join(", ")}`);
  }
  if (explanation.imports.length > 0) {
    lines.push(`imports: ${explanation.imports.join(", ")}`);
  }
  return lines.join("\n") + "\n";
}

export function formatGraphText(graph: BoundaryGraph): string {
  const lines = [
    `rsc-boundary graph  ${graph.framework}  ${graph.nodes.length} nodes  ${graph.edges.length} edges`,
    `client entries: ${graph.clientEntryPoints.length}`,
  ];
  for (const node of graph.nodes) {
    const dir = node.directive ? `  ${node.directive}` : "";
    lines.push(`${node.file}  ${node.kind}${dir}`);
  }
  if (graph.edges.length > 0) {
    lines.push("edges:");
    for (const edge of graph.edges) {
      lines.push(`  ${edge.from} -> ${edge.to}  (${edge.specifier})`);
    }
  }
  return lines.join("\n") + "\n";
}

export function toJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

interface SarifLog {
  $schema: string;
  version: "2.1.0";
  runs: Array<{
    tool: {
      driver: {
        name: string;
        version: string;
        informationUri: string;
        rules: Array<{
          id: string;
          shortDescription: { text: string };
          defaultConfiguration: { level: "error" | "warning" };
        }>;
      };
    };
    results: Array<{
      ruleId: string;
      level: "error" | "warning";
      message: { text: string };
      locations: Array<{
        physicalLocation: {
          artifactLocation: { uri: string };
          region: {
            startLine: number;
            startColumn: number;
            endLine: number;
            endColumn: number;
          };
        };
      }>;
    }>;
  }>;
}

export function formatSarif(
  result: AnalysisResult,
  version: string,
  rules: readonly RuleDefinition[] = RULES,
): string {
  const log: SarifLog = {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "rsc-boundary",
            version,
            informationUri: "https://github.com/foxted/rsc-boundary",
            rules: rules.map((rule) => ({
              id: rule.id,
              shortDescription: { text: rule.description },
              defaultConfiguration: { level: rule.severity },
            })),
          },
        },
        results: result.findings.map((f: Finding) => ({
          ruleId: f.ruleId,
          level: f.severity,
          message: {
            text: f.chain
              ? `${f.message} chain: ${f.chain.join(" -> ")}`
              : f.message,
          },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: f.file },
                region: {
                  startLine: f.line,
                  startColumn: f.column,
                  endLine: f.endLine,
                  endColumn: f.endColumn,
                },
              },
            },
          ],
        })),
      },
    ],
  };
  return toJson(log);
}

export function shouldFail(
  result: AnalysisResult,
  failOn: "error" | "warning",
): boolean {
  if (result.summary.error > 0) return true;
  if (failOn === "warning" && result.summary.warning > 0) return true;
  return false;
}
