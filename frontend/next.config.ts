import type { NextConfig } from "next";
import { createApiProxyRewrites } from "./src/lib/config/api-proxy";

const nextConfig: NextConfig = {
  experimental: {
    agentUpgrade: "security",
  },
  async rewrites() {
    return createApiProxyRewrites(process.env.WAYORA_API_ORIGIN);
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
