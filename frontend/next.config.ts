import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  devIndicators: false,
  outputFileTracingRoot: path.resolve(__dirname, ".."),
  outputFileTracingIncludes: {
    "/assets/*": ["../storage/public/assets/**/*"],
  },
  turbopack: {
    root: path.resolve(__dirname, ".."),
  },
  experimental: {
    agentUpgrade: false,
  },
  async rewrites() {
    const origin = process.env.API_INTERNAL_BASE_URL || "http://127.0.0.1:4000";
    return [
      { source: "/api/v1/:path*", destination: `${origin}/api/v1/:path*` },
      { source: "/assets.zip", destination: "/assets/assets.zip" },
    ];
  },
};

export default nextConfig;
