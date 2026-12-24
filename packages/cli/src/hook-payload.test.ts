import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  extractEditedFiles,
  filterSourceFiles,
  isStopHookActive,
  resolveHookCwd,
} from "./hook-payload";
import { isInsideRoot, isJsTsSource } from "./path-util";

describe("extractEditedFiles", () => {
  it("reads Claude PostToolUse Write/Edit file_path", () => {
    expect(
      extractEditedFiles({
        tool_name: "Write",
        tool_input: { file_path: "/proj/app/page.tsx", content: "x" },
        tool_response: { filePath: "/proj/app/page.tsx", type: "create" },
      }),
    ).toEqual(["/proj/app/page.tsx"]);
  });

  it("reads MultiEdit edits and Cursor file_path", () => {
    expect(
      extractEditedFiles({
        tool_input: {
          edits: [{ file_path: "/a.tsx" }, { file_path: "/b.ts" }],
        },
      }),
    ).toEqual(["/a.tsx", "/b.ts"]);
    expect(extractEditedFiles({ file_path: "/cursor/button.tsx" })).toEqual([
      "/cursor/button.tsx",
    ]);
  });
});

describe("isStopHookActive", () => {
  it("detects Claude stop_hook_active and Cursor loop/status fields", () => {
    expect(isStopHookActive({ stop_hook_active: true })).toBe(true);
    expect(isStopHookActive({ stop_hook_active: false })).toBe(false);
    expect(isStopHookActive({ loop_count: 1 })).toBe(true);
    expect(isStopHookActive({ loop_count: 0 })).toBe(false);
    expect(isStopHookActive({ status: "aborted" })).toBe(true);
    expect(isStopHookActive({ status: "completed", loop_count: 0 })).toBe(
      false,
    );
  });
});

describe("path guards", () => {
  it("skips non-JS/TS and paths outside the project", () => {
    const root = "/tmp/rsc-app";
    expect(isJsTsSource("app/page.tsx")).toBe(true);
    expect(isJsTsSource("app/page.md")).toBe(false);
    expect(isJsTsSource("types.d.ts")).toBe(false);
    expect(isInsideRoot(root, join(root, "app", "page.tsx"))).toBe(true);
    expect(isInsideRoot(root, "/etc/passwd.ts")).toBe(false);
    expect(
      filterSourceFiles(
        [join(root, "app", "page.tsx"), join(root, "README.md"), "/etc/x.ts"],
        root,
        root,
      ),
    ).toEqual([join(root, "app", "page.tsx")]);
  });

  it("resolves hook cwd from payload", () => {
    expect(resolveHookCwd({ cwd: "/from/claude" }, "/fallback")).toBe(
      "/from/claude",
    );
    expect(
      resolveHookCwd({ workspace_roots: ["/from/cursor"] }, "/fallback"),
    ).toBe("/from/cursor");
    expect(resolveHookCwd({}, "/fallback")).toBe("/fallback");
  });
});
