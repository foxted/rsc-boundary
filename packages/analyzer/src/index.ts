export {
  analyzeProject,
  buildBoundaryGraph,
  explainFile,
  prefixForTarget,
  resolveAnalyzeTarget,
} from "./analyze";
export { resolveFramework, detectFrameworkFromDir } from "./detect-framework";
export { findProjectRoot } from "./project";
export { RULES, RULE_BY_ID, severityFor } from "./constants";
export { AnalyzerError } from "./types";
export type {
  AnalysisResult,
  AnalyzeOptions,
  BoundaryGraph,
  BoundaryKind,
  Directive,
  FileExplanation,
  Finding,
  Framework,
  FrameworkOption,
  GraphEdge,
  GraphNode,
  Location,
  RuleDefinition,
  RuleId,
  Severity,
} from "./types";
