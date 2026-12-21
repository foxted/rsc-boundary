import { describe, expect, it } from "vitest";
import {
  getContentSecurityPolicy,
  getSecurityHeaders,
  POSTHOG_ORIGINS,
  SECURITY_HEADERS_SOURCE,
  VERCEL_ANALYTICS_ORIGIN,
} from "./security-headers";

describe("getContentSecurityPolicy", () => {
  it("blocks framing", () => {
    expect(getContentSecurityPolicy()).toContain("frame-ancestors 'none'");
    expect(getContentSecurityPolicy()).toContain("frame-src 'none'");
  });

  it("allows Next.js hydration scripts from self and inline", () => {
    expect(getContentSecurityPolicy()).toContain(
      "script-src 'self' 'unsafe-inline'",
    );
  });

  it("adds unsafe-eval only in development", () => {
    expect(getContentSecurityPolicy(true)).toContain("'unsafe-eval'");
    expect(getContentSecurityPolicy(false)).not.toContain("'unsafe-eval'");
  });

  it("permits the PostHog US ingest, assets, and app hosts", () => {
    const csp = getContentSecurityPolicy();

    for (const origin of POSTHOG_ORIGINS) {
      expect(csp).toContain(origin);
    }

    expect(csp).toMatch(/script-src[^;]*https:\/\/us-assets\.i\.posthog\.com/);
    expect(csp).toMatch(/connect-src[^;]*https:\/\/us\.i\.posthog\.com/);
    expect(csp).toMatch(/connect-src[^;]*https:\/\/us\.posthog\.com/);
  });

  it("permits Vercel Analytics scripts", () => {
    const csp = getContentSecurityPolicy();
    expect(csp).toMatch(
      new RegExp(`script-src[^;]*${VERCEL_ANALYTICS_ORIGIN}`),
    );
    expect(csp).toMatch(
      new RegExp(`connect-src[^;]*${VERCEL_ANALYTICS_ORIGIN}`),
    );
  });

  it("keeps fonts and images first-party", () => {
    const csp = getContentSecurityPolicy();
    expect(csp).toContain("font-src 'self'");
    expect(csp).toContain("img-src 'self' blob: data:");
  });

  it("allows inline styles for Shiki and Next.js", () => {
    expect(getContentSecurityPolicy()).toContain(
      "style-src 'self' 'unsafe-inline'",
    );
  });
});

describe("getSecurityHeaders", () => {
  it("returns the security-headers preset", () => {
    const map = Object.fromEntries(
      getSecurityHeaders().map((header) => [header.key, header.value]),
    );

    expect(map["Content-Security-Policy"]).toBe(getContentSecurityPolicy(false));
    expect(map["X-Content-Type-Options"]).toBe("nosniff");
    expect(map["Referrer-Policy"]).toBe("strict-origin-when-cross-origin");
    expect(map["X-Frame-Options"]).toBe("DENY");
    expect(map["Permissions-Policy"]).toContain("camera=()");
    expect(map["Permissions-Policy"]).toContain("microphone=()");
    expect(map["Permissions-Policy"]).toContain("geolocation=()");
    expect(map["Permissions-Policy"]).not.toContain("clipboard-write=()");
  });

  it("passes isDev through to the CSP", () => {
    const csp = getSecurityHeaders({ isDev: true }).find(
      (header) => header.key === "Content-Security-Policy",
    )?.value;

    expect(csp).toBe(getContentSecurityPolicy(true));
  });
});

describe("SECURITY_HEADERS_SOURCE", () => {
  it("matches all routes", () => {
    expect(SECURITY_HEADERS_SOURCE).toBe("/(.*)");
  });
});
