export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function prettyJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + "\n";
}

export function compactJson(value: unknown): string {
  return JSON.stringify(value) + "\n";
}

export interface ParsedJsonObject {
  ok: true;
  value: Record<string, unknown>;
}

export interface ParsedJsonFailure {
  ok: false;
  empty: boolean;
}

export function parseJsonObject(
  raw: string,
): ParsedJsonObject | ParsedJsonFailure {
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, empty: true };
  try {
    const value: unknown = JSON.parse(trimmed);
    if (!isRecord(value)) return { ok: false, empty: false };
    return { ok: true, value };
  } catch {
    return { ok: false, empty: false };
  }
}
