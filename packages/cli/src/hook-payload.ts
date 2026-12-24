import { isAbsolute, resolve } from "node:path";
import { isInsideRoot, isJsTsSource } from "./path-util";
import { isRecord } from "./json-util";

const PATH_KEYS = ["file_path", "path", "notebook_path", "filePath"] as const;

function pushPath(out: string[], value: unknown): void {
  if (typeof value === "string" && value.length > 0) {
    out.push(value);
  }
}

function collectFromRecord(
  record: Record<string, unknown>,
  out: string[],
): void {
  for (const key of PATH_KEYS) {
    pushPath(out, record[key]);
  }
  const edits = record.edits;
  if (Array.isArray(edits)) {
    for (const edit of edits) {
      if (isRecord(edit)) collectFromRecord(edit, out);
    }
  }
  const files = record.files;
  if (Array.isArray(files)) {
    for (const file of files) {
      if (typeof file === "string") pushPath(out, file);
      else if (isRecord(file)) collectFromRecord(file, out);
    }
  }
}

/** Pull edited file paths from Claude Code or Cursor hook stdin JSON. */
export function extractEditedFiles(payload: Record<string, unknown>): string[] {
  const out: string[] = [];
  collectFromRecord(payload, out);
  if (isRecord(payload.tool_input)) collectFromRecord(payload.tool_input, out);
  if (isRecord(payload.tool_response)) {
    collectFromRecord(payload.tool_response, out);
  }
  return [...new Set(out)];
}

export function resolveHookCwd(
  payload: Record<string, unknown>,
  fallbackCwd: string,
): string {
  if (typeof payload.cwd === "string" && payload.cwd.length > 0) {
    return resolve(fallbackCwd, payload.cwd);
  }
  const roots = payload.workspace_roots;
  if (Array.isArray(roots) && typeof roots[0] === "string" && roots[0]) {
    return resolve(fallbackCwd, roots[0]);
  }
  return fallbackCwd;
}

export function isStopHookActive(payload: Record<string, unknown>): boolean {
  if (payload.stop_hook_active === true) return true;
  if (payload.stopHookActive === true) return true;
  if (typeof payload.loop_count === "number" && payload.loop_count > 0) {
    return true;
  }
  if (typeof payload.loopCount === "number" && payload.loopCount > 0) {
    return true;
  }
  const status = payload.status;
  return status === "aborted" || status === "error";
}

export function filterSourceFiles(
  files: string[],
  cwd: string,
  projectRoot: string,
): string[] {
  const out: string[] = [];
  for (const file of files) {
    const abs = isAbsolute(file) ? resolve(file) : resolve(cwd, file);
    if (!isJsTsSource(abs)) continue;
    if (!isInsideRoot(projectRoot, abs)) continue;
    out.push(abs);
  }
  return [...new Set(out)];
}
