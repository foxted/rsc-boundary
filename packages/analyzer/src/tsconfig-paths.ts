import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import ts from "typescript";

export interface PathAlias {
  /** Prefix including trailing `*` when present, e.g. `@/*`. */
  pattern: string;
  prefix: string;
  hasWildcard: boolean;
  /** Absolute target prefixes, `*` already stripped. */
  targets: string[];
}

export interface TsconfigPaths {
  baseUrl: string | null;
  aliases: PathAlias[];
}

const TSCONFIG_CANDIDATES = [
  "tsconfig.json",
  "tsconfig.app.json",
  "jsconfig.json",
];

function readRawConfig(
  configPath: string,
): { options: ts.CompilerOptions } | null {
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  if (read.error || !read.config) return null;
  const parsed = ts.parseJsonConfigFileContent(
    read.config,
    ts.sys,
    dirname(configPath),
  );
  return { options: parsed.options };
}

export function loadTsconfigPaths(projectRoot: string): TsconfigPaths {
  let configPath: string | undefined;
  for (const name of TSCONFIG_CANDIDATES) {
    const candidate = join(projectRoot, name);
    if (existsSync(candidate)) {
      configPath = candidate;
      break;
    }
  }
  if (!configPath) {
    const found = ts.findConfigFile(
      projectRoot,
      ts.sys.fileExists,
      "tsconfig.json",
    );
    if (found) configPath = found;
  }
  if (!configPath) {
    return { baseUrl: null, aliases: [] };
  }

  const parsed = readRawConfig(configPath);
  if (!parsed) return { baseUrl: null, aliases: [] };

  const options = parsed.options;
  const configDir = dirname(configPath);
  const baseUrl = options.baseUrl ? resolve(configDir, options.baseUrl) : null;
  const aliases: PathAlias[] = [];
  const paths = options.paths ?? {};

  for (const [pattern, targets] of Object.entries(paths)) {
    const hasWildcard = pattern.includes("*");
    const prefix = hasWildcard ? pattern.replaceAll("*", "") : pattern;
    const resolvedTargets = (targets ?? []).map((target) => {
      const withoutStar = target.replaceAll("*", "");
      const from = baseUrl ?? configDir;
      return resolve(from, withoutStar);
    });
    aliases.push({ pattern, prefix, hasWildcard, targets: resolvedTargets });
  }

  aliases.sort((a, b) => b.prefix.length - a.prefix.length);
  return { baseUrl, aliases };
}

export function matchAlias(specifier: string, aliases: PathAlias[]): string[] {
  for (const alias of aliases) {
    if (alias.hasWildcard) {
      if (!specifier.startsWith(alias.prefix)) continue;
      const rest = specifier.slice(alias.prefix.length);
      return alias.targets.map((target) => join(target, rest));
    }
    if (specifier === alias.pattern) {
      return alias.targets.slice();
    }
  }
  return [];
}
