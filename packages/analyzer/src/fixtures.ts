import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export const FIXTURES_ROOT = join(here, "..", "test", "fixtures");

export function fixturePath(name: "next-app" | "start-app"): string {
  return join(FIXTURES_ROOT, name);
}
