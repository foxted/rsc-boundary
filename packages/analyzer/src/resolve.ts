import { existsSync, statSync } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { SOURCE_EXTENSIONS, isNodeBuiltinSpecifier } from "./constants";
import { matchAlias, type TsconfigPaths } from "./tsconfig-paths";
import type { Location, ResolvedImport } from "./types";

const SOURCE_EXT_SET = new Set<string>(SOURCE_EXTENSIONS);

function tryFile(abs: string): string | null {
  if (!existsSync(abs)) return null;
  try {
    if (statSync(abs).isFile()) return abs;
  } catch {
    return null;
  }
  return null;
}

function tryWithExtensions(base: string): string | null {
  const exact = tryFile(base);
  if (exact && SOURCE_EXT_SET.has(extname(exact))) return exact;

  const ext = extname(base);
  if (ext === ".js" || ext === ".jsx" || ext === ".mjs" || ext === ".cjs") {
    const tsExt = ext === ".jsx" ? ".tsx" : ".ts";
    const swapped = tryFile(base.slice(0, -ext.length) + tsExt);
    if (swapped) return swapped;
    if (ext === ".js") {
      const tsx = tryFile(base.slice(0, -ext.length) + ".tsx");
      if (tsx) return tsx;
    }
  }

  for (const sourceExt of SOURCE_EXTENSIONS) {
    const hit = tryFile(base + sourceExt);
    if (hit) return hit;
  }
  for (const sourceExt of SOURCE_EXTENSIONS) {
    const hit = tryFile(join(base, `index${sourceExt}`));
    if (hit) return hit;
  }
  return null;
}

export function resolveSpecifier(
  specifier: string,
  fromAbs: string,
  tsconfig: TsconfigPaths,
): string | null {
  if (specifier.startsWith("\0")) return null;
  if (isNodeBuiltinSpecifier(specifier)) return null;
  if (specifier === "server-only" || specifier === "client-only") return null;

  const isRelative =
    specifier.startsWith("./") ||
    specifier.startsWith("../") ||
    specifier === "." ||
    specifier === "..";

  if (isRelative) {
    return tryWithExtensions(resolve(dirname(fromAbs), specifier));
  }

  const aliasHits = matchAlias(specifier, tsconfig.aliases);
  for (const hit of aliasHits) {
    const resolved = tryWithExtensions(hit);
    if (resolved) return resolved;
  }

  if (tsconfig.baseUrl) {
    const fromBase = tryWithExtensions(resolve(tsconfig.baseUrl, specifier));
    if (fromBase) return fromBase;
  }

  return null;
}

export function describeImport(
  specifier: string,
  fromFile: string,
  fromAbs: string,
  loc: Location,
  tsconfig: TsconfigPaths,
  toProjectId: (abs: string) => string,
): ResolvedImport {
  const isNodeBuiltin = isNodeBuiltinSpecifier(specifier);
  const isServerOnly = specifier === "server-only";
  const abs =
    isNodeBuiltin || isServerOnly
      ? null
      : resolveSpecifier(specifier, fromAbs, tsconfig);
  return {
    specifier,
    fromFile,
    toFile: abs ? toProjectId(abs) : null,
    isExternal: !abs,
    isNodeBuiltin,
    isServerOnly,
    loc,
  };
}
