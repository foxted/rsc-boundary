import { readFileSync } from "node:fs";
import { runCli } from "./run";

function readStdin(): string {
  if (process.stdin.isTTY) return "";
  try {
    return readFileSync(0, "utf8");
  } catch {
    return "";
  }
}

const argv = process.argv.slice(2);
const stdin = argv[0] === "hook" ? readStdin() : "";
const result = runCli(argv, process.cwd(), stdin);
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
process.exitCode = result.exitCode;
