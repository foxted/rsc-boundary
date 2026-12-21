import { runCli } from "./run";

const result = runCli(process.argv.slice(2), process.cwd());
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
process.exitCode = result.exitCode;
