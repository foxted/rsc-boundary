import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { AnalyzerError, type Framework, type FrameworkOption } from "./types";

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

const NEXT_CONFIG_FILES = [
  "next.config.ts",
  "next.config.js",
  "next.config.mjs",
  "next.config.cjs",
];

const START_CONFIG_HINTS = [
  "app.config.ts",
  "app.config.js",
  "vite.config.ts",
  "vite.config.js",
];

export function readPackageJson(dir: string): PackageJson | null {
  const file = join(dir, "package.json");
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as PackageJson;
  } catch {
    return null;
  }
}

export function dependencyNames(pkg: PackageJson): Set<string> {
  return new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
    ...Object.keys(pkg.peerDependencies ?? {}),
  ]);
}

export function detectFrameworkFromDir(dir: string): Framework | null {
  const pkg = readPackageJson(dir);
  const deps = pkg ? dependencyNames(pkg) : new Set<string>();
  const hasNextDep = deps.has("next");
  const hasStartDep =
    deps.has("@tanstack/react-start") || deps.has("@tanstack/start");
  const hasNextConfig = NEXT_CONFIG_FILES.some((name) =>
    existsSync(join(dir, name)),
  );
  const hasStartConfig = START_CONFIG_HINTS.some((name) =>
    existsSync(join(dir, name)),
  );

  const looksNext = hasNextDep || hasNextConfig;
  const looksStart = hasStartDep || hasStartConfig;

  if (looksNext && !looksStart) return "next";
  if (looksStart && !looksNext) return "start";
  if (looksNext && looksStart) {
    if (hasNextConfig && !hasStartConfig) return "next";
    if (hasStartConfig && !hasNextConfig) return "start";
    if (hasNextDep && !hasStartDep) return "next";
    if (hasStartDep && !hasNextDep) return "start";
    return "next";
  }
  return null;
}

export function resolveFramework(
  projectRoot: string,
  option: FrameworkOption = "auto",
): Framework {
  if (option === "next" || option === "start") return option;
  const detected = detectFrameworkFromDir(projectRoot);
  if (detected) return detected;
  throw new AnalyzerError(
    `Could not detect Next.js or TanStack Start in ${projectRoot}. Pass --framework next|start.`,
  );
}
