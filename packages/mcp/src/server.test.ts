import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { createServer, SERVER_NAME, TOOL_NAMES } from "./server";

const analyzerFixtures = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "analyzer",
  "test",
  "fixtures",
);

const nextApp = join(analyzerFixtures, "next-app");
const startApp = join(analyzerFixtures, "start-app");

interface ConnectedPair {
  client: Client;
  close: () => Promise<void>;
}

async function connectPair(): Promise<ConnectedPair> {
  const server = createServer({ cwd: process.cwd() });
  const [clientTransport, serverTransport] =
    InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "mcp-test", version: "0.0.0" });
  await Promise.all([
    server.connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

function textOf(result: unknown): string {
  if (typeof result !== "object" || result === null) return "";
  if (!("content" in result) || !Array.isArray(result.content)) return "";
  const lines: string[] = [];
  for (const block of result.content) {
    if (
      typeof block === "object" &&
      block !== null &&
      "type" in block &&
      block.type === "text" &&
      "text" in block &&
      typeof block.text === "string"
    ) {
      lines.push(block.text);
    }
  }
  return lines.join("\n");
}

describe("listTools", () => {
  let pair: ConnectedPair | undefined;

  afterEach(async () => {
    await pair?.close();
    pair = undefined;
  });

  it("registers the three read-only tools", async () => {
    pair = await connectPair();
    const listed = await pair.client.listTools();
    const names = listed.tools.map((tool) => tool.name).sort();
    expect(names).toEqual([...TOOL_NAMES].sort());
    expect(listed.tools.every((tool) => tool.description)).toBe(true);
    for (const tool of listed.tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.annotations?.destructiveHint).toBe(false);
      expect(tool.annotations?.idempotentHint).toBe(true);
    }
    const init = pair.client.getServerVersion();
    expect(init?.name).toBe(SERVER_NAME);
  });
});

describe("check_boundaries", () => {
  let pair: ConnectedPair | undefined;

  afterEach(async () => {
    await pair?.close();
    pair = undefined;
  });

  it("returns diagnostics and summary for the next fixture", async () => {
    pair = await connectPair();
    const result = await pair.client.callTool({
      name: "check_boundaries",
      arguments: { path: nextApp, framework: "next" },
    });
    expect(result.isError).toBeFalsy();
    const body = result.structuredContent as {
      framework: string;
      filesAnalyzed: number;
      diagnostics: Array<{ rule: string; file: string; fix: string }>;
      summary: { error: number; warning: number; total: number };
    };
    expect(body.framework).toBe("next");
    expect(body.filesAnalyzed).toBeGreaterThan(0);
    expect(body.diagnostics.length).toBeGreaterThan(0);
    expect(body.diagnostics.some((d) => d.rule === "missing-use-client")).toBe(
      true,
    );
    expect(
      body.diagnostics.some((d) => d.file === "components/missing.tsx"),
    ).toBe(true);
    expect(body.diagnostics.every((d) => d.fix.length > 0)).toBe(true);
    expect(body.summary.total).toBe(body.diagnostics.length);
    expect(textOf(result)).toContain("missing-use-client");
  });

  it("filters by file path, severity, and rule", async () => {
    pair = await connectPair();
    const result = await pair.client.callTool({
      name: "check_boundaries",
      arguments: {
        path: join(nextApp, "components", "unnecessary.tsx"),
        severity: "warning",
        rules: ["unnecessary-use-client"],
      },
    });
    expect(result.isError).toBeFalsy();
    const body = result.structuredContent as {
      diagnostics: Array<{ rule: string; severity: string; file: string }>;
    };
    expect(body.diagnostics.length).toBeGreaterThan(0);
    expect(
      body.diagnostics.every(
        (d) =>
          d.rule === "unnecessary-use-client" &&
          d.severity === "warning" &&
          d.file === "components/unnecessary.tsx",
      ),
    ).toBe(true);
  });
});

describe("explain_file", () => {
  let pair: ConnectedPair | undefined;

  afterEach(async () => {
    await pair?.close();
    pair = undefined;
  });

  it("explains client-inherited classification and chains", async () => {
    pair = await connectPair();
    const file = join(nextApp, "components", "inherited-hooks.ts");
    const result = await pair.client.callTool({
      name: "explain_file",
      arguments: { file, framework: "next" },
    });
    expect(result.isError).toBeFalsy();
    const body = result.structuredContent as {
      kind: string;
      clientChains: string[][];
      diagnostics: unknown[];
    };
    expect(body.kind).toBe("client-inherited");
    expect(body.clientChains.length).toBeGreaterThan(0);
    expect(textOf(result)).toContain("kind: client-inherited");
    expect(textOf(result)).toContain("components/ok-client.tsx");
  });
});

describe("get_boundary_graph", () => {
  let pair: ConnectedPair | undefined;

  afterEach(async () => {
    await pair?.close();
    pair = undefined;
  });

  it("returns nodes, edges, client entries, and summary metrics", async () => {
    pair = await connectPair();
    const result = await pair.client.callTool({
      name: "get_boundary_graph",
      arguments: { path: startApp, framework: "start" },
    });
    expect(result.isError).toBeFalsy();
    const body = result.structuredContent as {
      framework: string;
      nodes: unknown[];
      edges: unknown[];
      clientEntryPoints: string[];
      summary: {
        nodeCount: number;
        truncated: boolean;
        byKind: { server: number };
      };
    };
    expect(body.framework).toBe("start");
    expect(body.nodes.length).toBeGreaterThan(0);
    expect(body.summary.nodeCount).toBe(body.nodes.length);
    expect(body.summary.truncated).toBe(false);
    expect(body.clientEntryPoints).toContain("app/components/ok-client.tsx");
    expect(textOf(result)).toContain("nodes");
  });

  it("honors maxNodes truncation", async () => {
    pair = await connectPair();
    const result = await pair.client.callTool({
      name: "get_boundary_graph",
      arguments: { path: nextApp, framework: "next", maxNodes: 2 },
    });
    expect(result.isError).toBeFalsy();
    const body = result.structuredContent as {
      nodes: unknown[];
      summary: { nodeCount: number; returnedNodes: number; truncated: boolean };
    };
    expect(body.summary.truncated).toBe(true);
    expect(body.nodes.length).toBe(2);
    expect(body.summary.returnedNodes).toBe(2);
    expect(body.summary.nodeCount).toBeGreaterThan(2);
  });
});

describe("tool errors", () => {
  let pair: ConnectedPair | undefined;

  afterEach(async () => {
    await pair?.close();
    pair = undefined;
  });

  it("returns isError for a missing check path", async () => {
    pair = await connectPair();
    const result = await pair.client.callTool({
      name: "check_boundaries",
      arguments: { path: "/tmp/does-not-exist-rsc-boundary-mcp" },
    });
    expect(result.isError).toBe(true);
    const body = result.structuredContent as { error: string };
    expect(body.error).toMatch(/not found/i);
    expect(textOf(result)).toMatch(/not found/i);
  });

  it("returns isError for a missing explain file", async () => {
    pair = await connectPair();
    const result = await pair.client.callTool({
      name: "explain_file",
      arguments: { file: "/tmp/does-not-exist-rsc-boundary-mcp.tsx" },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/not found/i);
  });
});

describe("check_boundaries git filters", () => {
  const temps: string[] = [];
  let pair: ConnectedPair | undefined;

  afterEach(async () => {
    await pair?.close();
    pair = undefined;
    for (const dir of temps.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("limits diagnostics to --changed files", async () => {
    const dir = mkdtempSync(join(tmpdir(), "rsc-boundary-mcp-git-"));
    temps.push(dir);
    mkdirSync(join(dir, "app"), { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ name: "tmp", dependencies: { next: "16.0.0" } }),
    );
    writeFileSync(
      join(dir, "app", "page.tsx"),
      "export default function Page() { return <div />; }\n",
    );
    execFileSync("git", ["init"], { cwd: dir });
    execFileSync("git", ["config", "user.email", "test@example.com"], {
      cwd: dir,
    });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
    execFileSync("git", ["add", "."], { cwd: dir });
    execFileSync("git", ["commit", "-m", "init"], { cwd: dir });
    writeFileSync(
      join(dir, "app", "missing.tsx"),
      `import { useState } from "react";
export function Missing() {
  const [v, setV] = useState(0);
  return <button onClick={() => setV(v + 1)}>{v}</button>;
}
`,
    );

    const server = createServer({ cwd: dir });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "mcp-test", version: "0.0.0" });
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);
    pair = {
      client,
      close: async () => {
        await client.close();
        await server.close();
      },
    };

    const result = await client.callTool({
      name: "check_boundaries",
      arguments: { path: dir, changed: true, framework: "next" },
    });
    expect(result.isError).toBeFalsy();
    const body = result.structuredContent as {
      diagnostics: Array<{ file: string; rule: string }>;
    };
    expect(body.diagnostics.length).toBeGreaterThan(0);
    expect(body.diagnostics.every((d) => d.file === "app/missing.tsx")).toBe(
      true,
    );
    expect(body.diagnostics.some((d) => d.rule === "missing-use-client")).toBe(
      true,
    );
  });
});
