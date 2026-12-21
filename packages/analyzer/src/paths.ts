import { dirname, join, relative, resolve, sep } from "node:path";

export function toPosix(filePath: string): string {
  return filePath.split(sep).join("/");
}

export function toProjectId(projectRoot: string, absPath: string): string {
  return toPosix(relative(projectRoot, absPath));
}

export function resolveAbs(projectRoot: string, idOrAbs: string): string {
  if (idOrAbs.startsWith("/") || /^[A-Za-z]:[\\/]/.test(idOrAbs)) {
    return resolve(idOrAbs);
  }
  return resolve(projectRoot, idOrAbs);
}

export function walkUp(startDir: string): string[] {
  const dirs: string[] = [];
  let current = resolve(startDir);
  while (true) {
    dirs.push(current);
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return dirs;
}

export function joinPosix(...parts: string[]): string {
  return toPosix(join(...parts));
}
