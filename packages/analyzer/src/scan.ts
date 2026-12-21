import { readdirSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import { IGNORE_DIR_NAMES, SOURCE_EXTENSIONS } from "./constants";
import { toPosix } from "./paths";

const SOURCE_EXT_SET = new Set<string>(SOURCE_EXTENSIONS);

function isSkippedFileName(name: string): boolean {
  if (name.endsWith(".d.ts")) return true;
  if (name.endsWith(".gen.ts") || name.endsWith(".gen.tsx")) return true;
  if (/\.(test|spec|stories)\.(tsx|ts|jsx|js)$/.test(name)) return true;
  return false;
}

function walk(dir: string, out: string[]): void {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.name.startsWith(".") && entry.name !== ".") {
      if (IGNORE_DIR_NAMES.has(entry.name)) continue;
      if (entry.isDirectory()) continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORE_DIR_NAMES.has(entry.name)) continue;
      walk(full, out);
      continue;
    }
    if (!entry.isFile()) continue;
    if (isSkippedFileName(entry.name)) continue;
    if (!SOURCE_EXT_SET.has(extname(entry.name))) continue;
    try {
      if (statSync(full).size > 1_500_000) continue;
    } catch {
      continue;
    }
    out.push(full);
  }
}

export function scanSourceFiles(projectRoot: string): string[] {
  const files: string[] = [];
  walk(projectRoot, files);
  files.sort((a, b) => toPosix(a).localeCompare(toPosix(b)));
  return files;
}
