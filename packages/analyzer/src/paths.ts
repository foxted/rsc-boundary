import { dirname, relative, resolve, sep } from "node:path";

export function toPosix(filePath: string): string {
  return filePath.split(sep).join("/");
}

export function toProjectId(projectRoot: string, absPath: string): string {
  return toPosix(relative(projectRoot, absPath));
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
