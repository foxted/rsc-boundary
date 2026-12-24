import { dirname, join } from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { describe, expect, it } from "vitest";
import { createServer, TOOL_NAMES } from "./server";

const nextApp = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "analyzer",
  "test",
  "fixtures",
  "next-app",
);

interface JsonRpcSuccess {
  jsonrpc: "2.0";
  id: number;
  result: unknown;
}

function writeMessage(stream: PassThrough, message: object): void {
  stream.write(`${JSON.stringify(message)}\n`);
}

async function readResult(
  stream: PassThrough,
  id: number,
  timeoutMs = 8000,
): Promise<JsonRpcSuccess> {
  let buffer = "";
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      stream.off("data", onData);
      reject(new Error(`Timed out waiting for JSON-RPC id ${id}`));
    }, timeoutMs);
    const onData = (chunk: Buffer | string) => {
      buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        let parsed: { id?: unknown; result?: unknown; error?: unknown };
        try {
          parsed = JSON.parse(line) as {
            id?: unknown;
            result?: unknown;
            error?: unknown;
          };
        } catch {
          continue;
        }
        if (parsed.id !== id) continue;
        clearTimeout(timer);
        stream.off("data", onData);
        if ("error" in parsed && parsed.error) {
          reject(new Error(`JSON-RPC error: ${JSON.stringify(parsed.error)}`));
          return;
        }
        resolve(parsed as JsonRpcSuccess);
      }
    };
    stream.on("data", onData);
  });
}

describe("stdio transport", () => {
  it("handshakes and runs check_boundaries against a fixture", async () => {
    const incoming = new PassThrough();
    const outgoing = new PassThrough();
    const server = createServer({ cwd: process.cwd() });
    const transport = new StdioServerTransport(incoming, outgoing);
    await server.connect(transport);

    writeMessage(incoming, {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "stdio-test", version: "0.0.0" },
      },
    });
    const init = await readResult(outgoing, 1);
    const initResult = init.result as {
      serverInfo: { name: string };
      capabilities: { tools?: unknown };
    };
    expect(initResult.serverInfo.name).toBe("rsc-boundary");
    expect(initResult.capabilities.tools).toBeTruthy();

    writeMessage(incoming, {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    });

    writeMessage(incoming, {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    const listed = await readResult(outgoing, 2);
    const tools = listed.result as {
      tools: Array<{ name: string; annotations?: { readOnlyHint?: boolean } }>;
    };
    expect(tools.tools.map((tool) => tool.name).sort()).toEqual(
      [...TOOL_NAMES].sort(),
    );

    writeMessage(incoming, {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: {
        name: "check_boundaries",
        arguments: { path: nextApp, framework: "next" },
      },
    });
    const call = await readResult(outgoing, 3);
    const payload = call.result as {
      isError?: boolean;
      structuredContent: {
        diagnostics: Array<{ rule: string }>;
        summary: { total: number };
      };
      content: Array<{ type: string; text?: string }>;
    };
    expect(payload.isError).toBeFalsy();
    expect(payload.structuredContent.diagnostics.length).toBeGreaterThan(0);
    expect(
      payload.content.some(
        (block) =>
          block.type === "text" &&
          typeof block.text === "string" &&
          block.text.includes("missing-use-client"),
      ),
    ).toBe(true);

    await server.close();
    incoming.end();
    outgoing.end();
  });
});
