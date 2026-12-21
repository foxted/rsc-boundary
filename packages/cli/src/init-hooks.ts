import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isRecord, parseJsonObject, prettyJson } from "./json-util";
import { UsageError, type HookAgent, type ParsedCli } from "./parse-args";
import type { RunResult } from "./run";

export const DEFAULT_HOOK_BIN = "npx --no-install rsc-boundary";

const CLAUDE_POST_MARKER = "rsc-boundary hook claude-post-tool";
const CLAUDE_STOP_MARKER = "rsc-boundary hook claude-stop";
const CURSOR_EDIT_MARKER = "rsc-boundary hook cursor-after-edit";
const CURSOR_STOP_MARKER = "rsc-boundary hook cursor-stop";

const CLAUDE_POST_MATCHER = "Edit|Write|MultiEdit";

function hookCommand(bin: string, target: string): string {
  return `${bin} hook ${target}`;
}

function assertSafeBin(command: string): string {
  const trimmed = command.trim();
  if (!trimmed) {
    throw new UsageError("--command must be a non-empty command prefix.");
  }
  if (
    trimmed.includes("\n") ||
    trimmed.includes("\r") ||
    trimmed.includes("\0")
  ) {
    throw new UsageError("--command must not contain control characters.");
  }
  return trimmed;
}

function readObjectFile(
  absPath: string,
  label: string,
): Record<string, unknown> {
  if (!existsSync(absPath)) return {};
  const raw = readFileSync(absPath, "utf8");
  if (raw.trim() === "") return {};
  const parsed = parseJsonObject(raw);
  if (!parsed.ok) {
    throw new UsageError(`Cannot parse ${label}: file is not a JSON object.`);
  }
  return parsed.value;
}

function ensureHookMap(
  root: Record<string, unknown>,
  label: string,
): Record<string, unknown> {
  if (root.hooks === undefined) {
    root.hooks = {};
  }
  if (!isRecord(root.hooks)) {
    throw new UsageError(`${label} field "hooks" must be an object.`);
  }
  return root.hooks;
}

function ensureArray(
  hooks: Record<string, unknown>,
  event: string,
  label: string,
): unknown[] {
  const existing = hooks[event];
  if (existing === undefined) {
    const next: unknown[] = [];
    hooks[event] = next;
    return next;
  }
  if (!Array.isArray(existing)) {
    throw new UsageError(`${label} hooks.${event} must be an array.`);
  }
  return existing;
}

function upsertClaudeCommand(
  settings: Record<string, unknown>,
  event: string,
  matcher: string | undefined,
  command: string,
  marker: string,
  label: string,
): boolean {
  const hooks = ensureHookMap(settings, label);
  const groups = ensureArray(hooks, event, label);
  for (const group of groups) {
    if (!isRecord(group)) continue;
    const handlers = group.hooks;
    if (!Array.isArray(handlers)) continue;
    for (const handler of handlers) {
      if (!isRecord(handler)) continue;
      if (
        typeof handler.command === "string" &&
        handler.command.includes(marker)
      ) {
        if (handler.command === command) return false;
        handler.command = command;
        return true;
      }
    }
  }
  const handler: Record<string, unknown> = {
    type: "command",
    command,
  };
  const group: Record<string, unknown> = {};
  if (matcher !== undefined) group.matcher = matcher;
  group.hooks = [handler];
  groups.push(group);
  return true;
}

function upsertCursorCommand(
  file: Record<string, unknown>,
  event: string,
  command: string,
  marker: string,
  label: string,
): boolean {
  if (file.version === undefined) file.version = 1;
  const hooks = ensureHookMap(file, label);
  const list = ensureArray(hooks, event, label);
  for (const entry of list) {
    if (!isRecord(entry)) continue;
    if (typeof entry.command === "string" && entry.command.includes(marker)) {
      if (entry.command === command) return false;
      entry.command = command;
      return true;
    }
  }
  list.push({ command });
  return true;
}

function writeOrPreview(
  absPath: string,
  relPath: string,
  next: Record<string, unknown>,
  dryRun: boolean,
): { changed: boolean; text: string; relPath: string } {
  const text = prettyJson(next);
  const previous = existsSync(absPath) ? readFileSync(absPath, "utf8") : "";
  const changed = previous !== text;
  if (changed && !dryRun) {
    mkdirSync(dirname(absPath), { recursive: true });
    writeFileSync(absPath, text, "utf8");
  }
  return { changed, text, relPath };
}

function wantsAgent(agent: HookAgent, which: "claude" | "cursor"): boolean {
  return agent === "all" || agent === which;
}

export function runInitHooks(flags: ParsedCli, cwd: string): RunResult {
  const bin = assertSafeBin(flags.binCommand ?? DEFAULT_HOOK_BIN);
  const postEdit = flags.hookMode === "post-edit" || flags.hookMode === "both";
  const stop = flags.hookMode === "stop" || flags.hookMode === "both";
  const dryRun = flags.dryRun;
  const lines: string[] = [];
  const written: string[] = [];

  if (wantsAgent(flags.agent, "claude")) {
    const relPath = ".claude/settings.json";
    const absPath = join(cwd, ".claude", "settings.json");
    const settings = readObjectFile(absPath, relPath);
    let changed = false;
    if (postEdit) {
      changed =
        upsertClaudeCommand(
          settings,
          "PostToolUse",
          CLAUDE_POST_MATCHER,
          hookCommand(bin, "claude-post-tool"),
          CLAUDE_POST_MARKER,
          relPath,
        ) || changed;
    }
    if (stop) {
      changed =
        upsertClaudeCommand(
          settings,
          "Stop",
          undefined,
          hookCommand(bin, "claude-stop"),
          CLAUDE_STOP_MARKER,
          relPath,
        ) || changed;
    }
    const result = writeOrPreview(absPath, relPath, settings, dryRun);
    if (!changed && !result.changed) {
      lines.push(`No changes (${relPath} already has rsc-boundary hooks).`);
    } else if (dryRun) {
      lines.push(`Would write ${relPath}:`);
      lines.push(result.text.trimEnd());
    } else {
      written.push(relPath);
    }
  }

  if (wantsAgent(flags.agent, "cursor")) {
    const relPath = ".cursor/hooks.json";
    const absPath = join(cwd, ".cursor", "hooks.json");
    const file = readObjectFile(absPath, relPath);
    let changed = false;
    if (postEdit) {
      changed =
        upsertCursorCommand(
          file,
          "afterFileEdit",
          hookCommand(bin, "cursor-after-edit"),
          CURSOR_EDIT_MARKER,
          relPath,
        ) || changed;
    }
    if (stop) {
      changed =
        upsertCursorCommand(
          file,
          "stop",
          hookCommand(bin, "cursor-stop"),
          CURSOR_STOP_MARKER,
          relPath,
        ) || changed;
    }
    const result = writeOrPreview(absPath, relPath, file, dryRun);
    if (!changed && !result.changed) {
      lines.push(`No changes (${relPath} already has rsc-boundary hooks).`);
    } else if (dryRun) {
      lines.push(`Would write ${relPath}:`);
      lines.push(result.text.trimEnd());
    } else {
      written.push(relPath);
    }
  }

  for (const file of written) {
    lines.push(`Wrote ${file}`);
  }

  return {
    stdout: lines.join("\n") + (lines.length > 0 ? "\n" : ""),
    stderr: "",
    exitCode: 0,
  };
}
