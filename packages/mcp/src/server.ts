import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { formatCheckText, formatExplainText, formatGraphText } from "./format";
import { runCheckBoundaries, runExplainFile, runGetBoundaryGraph } from "./run";

export const SERVER_NAME = "rsc-boundary";

export const TOOL_NAMES = [
  "check_boundaries",
  "explain_file",
  "get_boundary_graph",
] as const;

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
} as const;

const frameworkSchema = z
  .enum(["auto", "next", "start"])
  .optional()
  .describe(
    "RSC framework. auto detects Next.js App Router vs TanStack Start from the project.",
  );

const ruleIdSchema = z.enum([
  "unnecessary-use-client",
  "client-boundary-too-high",
  "server-import-in-client",
  "non-serializable-prop",
  "missing-use-client",
]);

const checkBoundariesInput = {
  path: z
    .string()
    .optional()
    .describe(
      "Project directory or source file to analyze. Defaults to the process working directory.",
    ),
  files: z
    .array(z.string())
    .optional()
    .describe(
      "Restrict diagnostics to these source files (absolute or relative to cwd).",
    ),
  framework: frameworkSchema,
  changed: z
    .boolean()
    .optional()
    .describe("Only git modified and untracked files."),
  since: z
    .string()
    .optional()
    .describe(
      "Only files changed since this git ref (for example origin/main).",
    ),
  severity: z
    .enum(["error", "warning"])
    .optional()
    .describe("Keep diagnostics of this severity only."),
  rules: z
    .array(ruleIdSchema)
    .optional()
    .describe("Keep diagnostics whose rule id is in this list."),
};

const explainFileInput = {
  file: z
    .string()
    .describe("Source file to classify (absolute or relative to cwd)."),
  projectRoot: z
    .string()
    .optional()
    .describe(
      "App package root (folder with package.json). Inferred from the file when omitted.",
    ),
  framework: frameworkSchema,
};

const getBoundaryGraphInput = {
  path: z
    .string()
    .optional()
    .describe(
      "Project directory or file used to scope the graph. Defaults to the process working directory.",
    ),
  framework: frameworkSchema,
  maxNodes: z
    .number()
    .int()
    .min(1)
    .max(2000)
    .optional()
    .describe(
      "Max nodes to return (default 200). Summary metrics still describe the full graph.",
    ),
};

export interface CreateServerOptions {
  cwd?: string;
  version?: string;
}

function packageVersion(): string {
  const pkgPath = join(
    dirname(fileURLToPath(import.meta.url)),
    "..",
    "package.json",
  );
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string };
  return pkg.version;
}

function toStructured(value: object): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

function toolOk(text: string, output: object): CallToolResult {
  return {
    content: [{ type: "text", text }],
    structuredContent: toStructured(output),
  };
}

function toolError(error: unknown): CallToolResult {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [{ type: "text", text: message }],
    structuredContent: { error: message },
  };
}

export function createServer(options: CreateServerOptions = {}): McpServer {
  const cwd = options.cwd ?? process.cwd();
  const version = options.version ?? packageVersion();
  const server = new McpServer({
    name: SERVER_NAME,
    version,
  });

  server.registerTool(
    "check_boundaries",
    {
      title: "Check RSC boundaries",
      description:
        "Analyze a Next.js App Router or TanStack Start project for React Server Component vs Client Component issues. Returns diagnostics (rule, severity, file, line, column, message, fix) and summary counts. Read-only; never writes files.",
      inputSchema: checkBoundariesInput,
      annotations: READ_ONLY,
    },
    (args) => {
      try {
        const output = runCheckBoundaries(args, cwd);
        return toolOk(formatCheckText(output), output);
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "explain_file",
    {
      title: "Explain RSC file classification",
      description:
        'Explain why a source file is classified as server, client-entry, client-inherited, or shared. Includes the nearest "use client" import chain and diagnostics for that file. Read-only; never writes files.',
      inputSchema: explainFileInput,
      annotations: READ_ONLY,
    },
    (args) => {
      try {
        const output = runExplainFile(args, cwd);
        return toolOk(formatExplainText(output), output);
      } catch (error) {
        return toolError(error);
      }
    },
  );

  server.registerTool(
    "get_boundary_graph",
    {
      title: "Get RSC boundary graph",
      description:
        "Return the RSC module boundary graph: nodes (file, kind, directive), edges, client entry points, and summary metrics. Scope with path and maxNodes so the result fits in context. Read-only; never writes files.",
      inputSchema: getBoundaryGraphInput,
      annotations: READ_ONLY,
    },
    (args) => {
      try {
        const output = runGetBoundaryGraph(args, cwd);
        return toolOk(formatGraphText(output), output);
      } catch (error) {
        return toolError(error);
      }
    },
  );

  return server;
}

export async function startStdioServer(
  options: CreateServerOptions = {},
): Promise<void> {
  const server = createServer(options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
