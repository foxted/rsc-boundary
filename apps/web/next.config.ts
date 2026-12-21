import type { NextConfig } from "next";
import {
  getSecurityHeaders,
  SECURITY_HEADERS_SOURCE,
} from "./lib/security-headers";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    optimizePackageImports: ["lucide-react"],
  },
  skipTrailingSlashRedirect: true,
  async headers() {
    return [
      {
        source: SECURITY_HEADERS_SOURCE,
        headers: getSecurityHeaders({
          isDev: process.env.NODE_ENV !== "production",
        }),
      },
    ];
  },
  async rewrites() {
    return [
      {
        source: "/rscb/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/rscb/array/:path*",
        destination: "https://us-assets.i.posthog.com/array/:path*",
      },
      {
        source: "/rscb/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },
};

export default nextConfig;
