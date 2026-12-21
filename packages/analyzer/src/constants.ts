import { builtinModules } from "node:module";
import type { RuleDefinition, RuleId, Severity } from "./types";

export const SOURCE_EXTENSIONS = [".tsx", ".ts", ".jsx", ".js", ".mjs", ".cjs"] as const;

export const INDEX_BASENAMES = SOURCE_EXTENSIONS.map((ext) => `index${ext}`);

export const IGNORE_DIR_NAMES = new Set([
  "node_modules",
  "dist",
  ".next",
  ".output",
  ".vinxi",
  "build",
  "coverage",
  ".git",
  ".turbo",
  "out",
  ".vercel",
  ".deepsec",
  ".cache",
]);

/** React (and common RSC-framework) hooks that require a Client Component. */
export const CLIENT_HOOKS = new Set([
  "useState",
  "useEffect",
  "useLayoutEffect",
  "useInsertionEffect",
  "useRef",
  "useImperativeHandle",
  "useContext",
  "useReducer",
  "useCallback",
  "useMemo",
  "useSyncExternalStore",
  "useDeferredValue",
  "useTransition",
  "useOptimistic",
  "useActionState",
  "useFormStatus",
  "useFormState",
  "useSearchParams",
  "usePathname",
  "useSelectedLayoutSegment",
  "useSelectedLayoutSegments",
  "useReportWebVitals",
  "useLinkStatus",
  "useNavigate",
  "useMatch",
  "useRouterState",
  "useSearch",
]);

export const BROWSER_GLOBALS = new Set([
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "navigator",
  "location",
  "history",
  "screen",
  "alert",
  "confirm",
  "prompt",
  "HTMLElement",
  "Element",
  "MutationObserver",
  "IntersectionObserver",
  "ResizeObserver",
  "matchMedia",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "getComputedStyle",
  "XMLHttpRequest",
  "WebSocket",
  "Worker",
  "SharedWorker",
  "indexedDB",
  "caches",
  "customElements",
  "visualViewport",
]);

const builtinSet = new Set<string>();
for (const name of builtinModules) {
  builtinSet.add(name);
  if (name.startsWith("node:")) {
    builtinSet.add(name.slice("node:".length));
  } else {
    builtinSet.add(`node:${name}`);
  }
}

export const NODE_BUILTINS = builtinSet;

export const PUBLIC_ENV_EXACT = new Set(["NODE_ENV"]);

export const PUBLIC_ENV_PREFIXES = ["NEXT_PUBLIC_", "VITE_"] as const;

export const NEXT_REQUIRED_CLIENT_BASENAMES = new Set([
  "error.tsx",
  "error.ts",
  "error.jsx",
  "error.js",
  "global-error.tsx",
  "global-error.ts",
  "global-error.jsx",
  "global-error.js",
]);

export const NEXT_ROUTE_ENTRY_NAMES = new Set([
  "page",
  "layout",
  "template",
  "default",
]);

export const RULES: readonly RuleDefinition[] = [
  {
    id: "unnecessary-use-client",
    severity: "warning",
    description:
      "File has 'use client' but uses no client hooks, browser APIs, event handlers, or class components.",
  },
  {
    id: "client-boundary-too-high",
    severity: "warning",
    description:
      "'use client' is on a route entry; extract interactive UI into a leaf Client Component.",
  },
  {
    id: "server-import-in-client",
    severity: "error",
    description:
      "A client-reachable module imports server-only code, Node.js built-ins, or non-public env vars.",
  },
  {
    id: "non-serializable-prop",
    severity: "error",
    description:
      "A Server Component passes a non-serializable prop across a server-to-client boundary.",
  },
  {
    id: "missing-use-client",
    severity: "error",
    description:
      "A Server Component uses client-only hooks, browser globals, or JSX event handlers without 'use client'.",
  },
] as const;

export const RULE_BY_ID: Record<RuleId, RuleDefinition> = Object.fromEntries(
  RULES.map((rule) => [rule.id, rule]),
) as Record<RuleId, RuleDefinition>;

export function severityFor(ruleId: RuleId): Severity {
  return RULE_BY_ID[ruleId].severity;
}

export function isPublicEnvName(name: string): boolean {
  if (PUBLIC_ENV_EXACT.has(name)) return true;
  return PUBLIC_ENV_PREFIXES.some((prefix) => name.startsWith(prefix));
}

export function isNodeBuiltinSpecifier(specifier: string): boolean {
  if (specifier.startsWith("node:")) return true;
  const bare = specifier.split("/")[0] ?? specifier;
  return NODE_BUILTINS.has(bare) || NODE_BUILTINS.has(`node:${bare}`);
}

export function isJsxEventHandlerName(name: string): boolean {
  return /^on[A-Z]/.test(name);
}
