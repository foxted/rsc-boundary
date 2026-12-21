export interface SecurityHeader {
  key: string;
  value: string;
}

export interface SecurityHeadersOptions {
  isDev?: boolean;
}

/**
 * PostHog US Cloud hosts this site actually uses:
 * - us.posthog.com: client `ui_host` (toolbar / app links)
 * - us.i.posthog.com: ingest (also `NEXT_PUBLIC_POSTHOG_HOST` for posthog-node)
 * - us-assets.i.posthog.com: SDK assets and remote config
 *
 * Browser ingest/assets are reverse-proxied through `/rscb` (`'self'`), but the
 * SDK still needs these origins for `ui_host` and any non-proxied fallbacks.
 */
export const POSTHOG_ORIGINS = [
  "https://us.posthog.com",
  "https://us.i.posthog.com",
  "https://us-assets.i.posthog.com",
] as const;

/** `@vercel/analytics` debug script. Production uses same-origin `/_vercel/insights`. */
export const VERCEL_ANALYTICS_ORIGIN = "https://va.vercel-scripts.com";

export const SECURITY_HEADERS_SOURCE = "/(.*)";

export const PERMISSIONS_POLICY = [
  "accelerometer=()",
  "autoplay=()",
  "camera=()",
  "display-capture=()",
  "encrypted-media=()",
  "fullscreen=()",
  "geolocation=()",
  "gyroscope=()",
  "magnetometer=()",
  "microphone=()",
  "midi=()",
  "payment=()",
  "picture-in-picture=()",
  "publickey-credentials-get=()",
  "screen-wake-lock=()",
  "sync-xhr=()",
  "usb=()",
  "xr-spatial-tracking=()",
].join(", ");

export function getContentSecurityPolicy(isDev = false): string {
  const posthog = POSTHOG_ORIGINS.join(" ");
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    isDev ? "'unsafe-eval'" : undefined,
    posthog,
    VERCEL_ANALYTICS_ORIGIN,
  ]
    .filter((part): part is string => part !== undefined)
    .join(" ");

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self' ${posthog} ${VERCEL_ANALYTICS_ORIGIN}`,
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ];

  return directives.join("; ");
}

export function getSecurityHeaders(
  options: SecurityHeadersOptions = {},
): SecurityHeader[] {
  const isDev = options.isDev ?? false;

  return [
    {
      key: "Content-Security-Policy",
      value: getContentSecurityPolicy(isDev),
    },
    {
      key: "X-Content-Type-Options",
      value: "nosniff",
    },
    {
      key: "Referrer-Policy",
      value: "strict-origin-when-cross-origin",
    },
    {
      key: "Permissions-Policy",
      value: PERMISSIONS_POLICY,
    },
    {
      key: "X-Frame-Options",
      value: "DENY",
    },
  ];
}
