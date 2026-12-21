import { existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { detectFrameworkFromDir } from "./detect-framework";
import { walkUp } from "./paths";
import { AnalyzerError } from "./types";

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/**
 * Walk up from `start` looking for a Next.js / TanStack Start package root.
 * Falls back to the nearest package.json if no framework is detected.
 */
export function findProjectRoot(start: string): string {
  const startDir = isDirectory(start) ? start : dirname(start);
  let fallback: string | null = null;

  for (const dir of walkUp(startDir)) {
    const pkg = join(dir, "package.json");
    if (!existsSync(pkg)) continue;
    if (!fallback) fallback = dir;
    if (detectFrameworkFromDir(dir)) return dir;
  }

  if (fallback) return fallback;
  throw new AnalyzerError(
    `No package.json found from ${start}. Pass a Next.js or TanStack Start project path.`,
  );
}
