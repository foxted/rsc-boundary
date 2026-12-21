import { parseArgs } from "node:util";
import type { FrameworkOption } from "@rsc-boundary/analyzer";

export type Command = "check" | "explain" | "graph";
export type OutputFormat = "text" | "json" | "sarif";
export type FailOn = "error" | "warning";

export interface ParsedCli {
  command: Command;
  help: boolean;
  version: boolean;
  json: boolean;
  format: OutputFormat;
  changed: boolean;
  since: string | undefined;
  framework: FrameworkOption;
  failOn: FailOn;
  pathArg: string | undefined;
}

export class UsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UsageError";
  }
}

const HELP = `rsc-boundary - static RSC boundary analyzer

Usage:
  rsc-boundary check [path]
  rsc-boundary explain <file>
  rsc-boundary graph [path]

Options:
  --json                   JSON output (alias for --format json)
  --format text|json|sarif Output format (check/graph; explain: text|json)
  --changed                Only git modified and untracked files
  --since <ref>            Only files changed since a git ref
  --framework auto|next|start
  --fail-on error|warning  Exit 1 threshold for check (default: error)
  -h, --help
  -v, --version

Exit codes:
  0  clean (or findings below --fail-on)
  1  findings meet --fail-on
  2  usage or runtime error
`;

export function helpText(): string {
  return HELP;
}

function asFramework(value: string | undefined): FrameworkOption {
  const v = value ?? "auto";
  if (v === "auto" || v === "next" || v === "start") return v;
  throw new UsageError(`Invalid --framework '${v}'. Use auto, next, or start.`);
}

function asFormat(value: string | undefined, jsonFlag: boolean): OutputFormat {
  if (value) {
    if (value === "text" || value === "json" || value === "sarif") return value;
    throw new UsageError(
      `Invalid --format '${value}'. Use text, json, or sarif.`,
    );
  }
  return jsonFlag ? "json" : "text";
}

function asFailOn(value: string | undefined): FailOn {
  const v = value ?? "error";
  if (v === "error" || v === "warning") return v;
  throw new UsageError(`Invalid --fail-on '${v}'. Use error or warning.`);
}

export function parseCli(argv: string[]): ParsedCli {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        json: { type: "boolean", default: false },
        format: { type: "string" },
        changed: { type: "boolean", default: false },
        since: { type: "string" },
        framework: { type: "string", default: "auto" },
        "fail-on": { type: "string", default: "error" },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new UsageError(message);
  }

  const { values, positionals } = parsed;
  const commandRaw = positionals[0];
  const rest = positionals.slice(1);
  const help = values.help === true;
  const version = values.version === true;

  if (help || version) {
    return {
      command: "check",
      help,
      version,
      json: values.json === true,
      format: "text",
      changed: false,
      since: undefined,
      framework: "auto",
      failOn: "error",
      pathArg: undefined,
    };
  }

  if (!commandRaw) {
    throw new UsageError("Missing command. Use check, explain, or graph.");
  }
  if (
    commandRaw !== "check" &&
    commandRaw !== "explain" &&
    commandRaw !== "graph"
  ) {
    throw new UsageError(
      `Unknown command '${commandRaw}'. Use check, explain, or graph.`,
    );
  }

  if (commandRaw === "explain" && !rest[0]) {
    throw new UsageError("explain requires a file path.");
  }

  const json = values.json === true;
  const format = asFormat(values.format, json);
  if (commandRaw === "explain" && format === "sarif") {
    throw new UsageError(
      "explain does not support --format sarif. Use text or json.",
    );
  }

  return {
    command: commandRaw,
    help: false,
    version: false,
    json,
    format,
    changed: values.changed === true,
    since: values.since,
    framework: asFramework(values.framework),
    failOn: asFailOn(values["fail-on"]),
    pathArg: rest[0],
  };
}
