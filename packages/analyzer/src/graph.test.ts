import { describe, expect, it } from "vitest";
import { buildBoundaryGraph, explainFile } from "./analyze";
import { fixturePath } from "./fixtures";

describe("buildBoundaryGraph", () => {
  it("records client entries, barrel edges, and path aliases for Next.js", () => {
    const graph = buildBoundaryGraph({
      projectRoot: fixturePath("next-app"),
      framework: "next",
    });
    expect(graph.framework).toBe("next");
    expect(graph.clientEntryPoints).toContain("components/ok-client.tsx");
    expect(graph.clientEntryPoints).toContain("aliases/barrel/client-leaf.tsx");

    const page = graph.nodes.find((n) => n.file === "app/page.tsx");
    expect(page?.kind).toBe("server");

    const ok = graph.nodes.find((n) => n.file === "components/ok-client.tsx");
    expect(ok?.kind).toBe("client-entry");
    expect(ok?.directive).toBe("use client");

    const inherited = graph.nodes.find(
      (n) => n.file === "components/inherited-hooks.ts",
    );
    expect(inherited?.kind).toBe("client-inherited");

    const shared = graph.nodes.find((n) => n.file === "lib/shared.ts");
    expect(shared?.kind).toBe("shared");

    const aliasEdge = graph.edges.find(
      (e) => e.from === "app/page.tsx" && e.to === "aliased/from-alias.ts",
    );
    expect(aliasEdge?.specifier).toBe("@/aliased/from-alias");

    const barrelEdge = graph.edges.find(
      (e) => e.from === "app/page.tsx" && e.to === "aliases/barrel/index.ts",
    );
    expect(barrelEdge).toBeTruthy();
  });

  it("resolves ~ aliases for TanStack Start", () => {
    const graph = buildBoundaryGraph({
      projectRoot: fixturePath("start-app"),
      framework: "start",
    });
    const edge = graph.edges.find(
      (e) =>
        e.from === "app/routes/index.tsx" &&
        e.to === "app/components/ok-client.tsx",
    );
    expect(edge?.specifier).toBe("~/components/ok-client");
    expect(graph.clientEntryPoints).toContain("app/components/ok-client.tsx");
  });
});

describe("explainFile", () => {
  const root = fixturePath("next-app");

  it("explains a server route", () => {
    const explanation = explainFile(`${root}/app/page.tsx`, {
      projectRoot: root,
      framework: "next",
    });
    expect(explanation.kind).toBe("server");
    expect(explanation.directive).toBeNull();
    expect(explanation.clientChains).toEqual([]);
    expect(explanation.reason).toMatch(/not reachable/i);
  });

  it("explains a client entry", () => {
    const explanation = explainFile(`${root}/components/ok-client.tsx`, {
      projectRoot: root,
      framework: "next",
    });
    expect(explanation.kind).toBe("client-entry");
    expect(explanation.directive).toBe("use client");
    expect(explanation.clientChains[0]?.at(-1)).toBe(
      "components/ok-client.tsx",
    );
  });

  it("explains a client-inherited module with an import chain", () => {
    const explanation = explainFile(`${root}/components/inherited-hooks.ts`, {
      projectRoot: root,
      framework: "next",
    });
    expect(explanation.kind).toBe("client-inherited");
    expect(explanation.clientChains.length).toBeGreaterThan(0);
    expect(explanation.clientChains[0]).toContain("components/ok-client.tsx");
    expect(explanation.clientChains[0]).toContain(
      "components/inherited-hooks.ts",
    );
  });

  it("explains a shared module", () => {
    const explanation = explainFile(`${root}/lib/shared.ts`, {
      projectRoot: root,
      framework: "next",
    });
    expect(explanation.kind).toBe("shared");
    expect(explanation.importedBy).toContain("app/page.tsx");
    expect(explanation.importedBy).toContain("components/ok-client.tsx");
  });
});
