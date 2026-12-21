import { relative, sep } from "node:path";

export function toPosix(filePath: string): string {
  return filePath.split(sep).join("/");
}

export function toProjectRelative(
  projectRoot: string,
  absPath: string,
): string {
  return toPosix(relative(projectRoot, absPath));
}
