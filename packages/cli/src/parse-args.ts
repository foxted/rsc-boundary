import { parseArgs } from "node:util";
import type { FrameworkOption } from "@rsc-boundary/analyzer";

export type Command = "check" | "explain" | "graph" | "hook" | "init-hooks";
export type OutputFormat = "text" | "json" | "sarif";
export type FailOn = "error" | "warning";
export type HookTarget =
  | "claude-post-tool"
  | "claude-stop"
  | "cursor-after-edit"
  | "cursor-stop";
export type HookAgent = "claude" | "cursor" | "all";
export type HookMode = "post-edit" | "stop" | "both";

export const HOOK_TARGETS: readonly HookTarget[] = [
  "claude-post-tool",
  "claude-stop",
  "cursor-after-edit",
  "cursor-stop",
];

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
  hookTarget: HookTarget;
  cwdFlag: string | undefined;
  agent: HookAgent;
  hookMode: HookMode;
  dryRun: boolean;
  binCommand: string | undefined;
  block: boolean;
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
  rsc-boundary hook <target>
  rsc-boundary init-hooks

Options:
  --json                   JSON output (alias for --format json)
  --format text|json|sarif Output format (check/graph; explain: text|json)
  --changed                Only git modified and untracked files
  --since <ref>            Only files changed since a git ref
  --framework auto|next|start
  --fail-on error|warning  Exit 1 threshold for check; --block threshold for hooks
  --cwd <dir>              Working directory (hook, init-hooks)
  -h, --help
  -v, --version

Hook targets:
  claude-post-tool         Claude Code PostToolUse (Edit|Write|MultiEdit)
  claude-stop              Claude Code Stop
  cursor-after-edit        Cursor afterFileEdit
  cursor-stop              Cursor stop

Hook options:
  --block                  Claude: decision block instead of additionalContext

init-hooks options:
  --agent claude|cursor|all   Which agent config to write (default: all)
  --mode post-edit|stop|both  Which hook events to install (default: both)
  --command <cmd>             Binary prefix (default: npx --no-install rsc-boundary)
  --dry-run                   Print JSON that would be written

Exit codes:
  0  clean (or findings below --fail-on); hooks always exit 0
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

function asHookTarget(value: string | undefined): HookTarget {
  if (!value) {
    throw new UsageError(
      "hook requires a target: claude-post-tool, claude-stop, cursor-after-edit, cursor-stop.",
    );
  }
  if ((HOOK_TARGETS as readonly string[]).includes(value)) {
    return value as HookTarget;
  }
  throw new UsageError(
    `Unknown hook target '${value}'. Use claude-post-tool, claude-stop, cursor-after-edit, or cursor-stop.`,
  );
}

function asAgent(value: string | undefined): HookAgent {
  const v = value ?? "all";
  if (v === "claude" || v === "cursor" || v === "all") return v;
  throw new UsageError(`Invalid --agent '${v}'. Use claude, cursor, or all.`);
}

function asHookMode(value: string | undefined): HookMode {
  const v = value ?? "both";
  if (v === "post-edit" || v === "stop" || v === "both") return v;
  throw new UsageError(`Invalid --mode '${v}'. Use post-edit, stop, or both.`);
}

function emptyFlags(help: boolean, version: boolean): ParsedCli {
  return {
    command: "check",
    help,
    version,
    json: false,
    format: "text",
    changed: false,
    since: undefined,
    framework: "auto",
    failOn: "error",
    pathArg: undefined,
    hookTarget: "claude-post-tool",
    cwdFlag: undefined,
    agent: "all",
    hookMode: "both",
    dryRun: false,
    binCommand: undefined,
    block: false,
  };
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
        cwd: { type: "string" },
        help: { type: "boolean", short: "h", default: false },
        version: { type: "boolean", short: "v", default: false },
        block: { type: "boolean", default: false },
        agent: { type: "string" },
        mode: { type: "string" },
        command: { type: "string" },
        "dry-run": { type: "boolean", default: false },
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
    return emptyFlags(help, version);
  }

  if (!commandRaw) {
    throw new UsageError(
      "Missing command. Use check, explain, graph, hook, or init-hooks.",
    );
  }
  if (
    commandRaw !== "check" &&
    commandRaw !== "explain" &&
    commandRaw !== "graph" &&
    commandRaw !== "hook" &&
    commandRaw !== "init-hooks"
  ) {
    throw new UsageError(
      `Unknown command '${commandRaw}'. Use check, explain, graph, hook, or init-hooks.`,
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

  const hookTarget =
    commandRaw === "hook" ? asHookTarget(rest[0]) : "claude-post-tool";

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
    pathArg: commandRaw === "hook" ? undefined : rest[0],
    hookTarget,
    cwdFlag: values.cwd,
    agent: asAgent(values.agent),
    hookMode: asHookMode(values.mode),
    dryRun: values["dry-run"] === true,
    binCommand: values.command,
    block: values.block === true,
  };
}
