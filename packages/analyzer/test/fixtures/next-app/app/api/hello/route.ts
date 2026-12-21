import { readFileSync } from "fs";

export function GET() {
  return new Response(readFileSync("/etc/hostname", "utf8"));
}
