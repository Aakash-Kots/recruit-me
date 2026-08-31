import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  // CI gates typecheck separately; keep the build focused on bundling.
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    serverActions: {
      // Resume uploads flow through server actions.
      bodySizeLimit: "10mb",
    },
  },
};

export default withSentryConfig(nextConfig, {
  silent: true,
  tunnelRoute: "/monitoring",
});
