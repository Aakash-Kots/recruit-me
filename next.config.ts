import type { NextConfig } from "next";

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

export default nextConfig;
