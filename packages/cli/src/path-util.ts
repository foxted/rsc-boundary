import { extname, isAbsolute, relative, resolve, sep } from "node:path";

const JS_TS_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx"]);

export function toPosix(filePath: string): string {
  return filePath.split(sep).join("/");
}

export function toProjectRelative(
  projectRoot: string,
  absPath: string,
): string {
  return toPosix(relative(projectRoot, absPath));
}

/** True when `absPath` resolves inside `root` (rejects `..` traversal). */
export function isInsideRoot(root: string, absPath: string): boolean {
  const rootAbs = resolve(root);
  const fileAbs = resolve(absPath);
  const rel = relative(rootAbs, fileAbs);
  if (rel === "") return true;
  if (isAbsolute(rel)) return false;
  if (rel === "..") return false;
  return !rel.startsWith(`..${sep}`);
}

export function isJsTsSource(filePath: string): boolean {
  const posix = toPosix(filePath);
  if (posix.endsWith(".d.ts")) return false;
  return JS_TS_EXTENSIONS.has(extname(posix).toLowerCase());
}
