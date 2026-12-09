import { networkInterfaces } from "node:os";
import { lanConfig } from "./scripts/lan-config.mjs";

/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },
  // Allow dev scripts on this PC's LAN addresses so forms can hydrate there.
  allowedDevOrigins: ["127.0.0.1", ...lanConfig(networkInterfaces()).urls.map(url => new URL(url).hostname)],
  async headers() {
    return [
      {
        source: "/images/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" },
        ],
      },
      {
        source: "/unity/:dir/:file(session.js|avatar.js|bridge.js)",
        headers: [
          { key: "Cache-Control", value: "public, max-age=300, stale-while-revalidate=86400" },
        ],
      },
    ];
  },
  webpack: (config) => {
    config.watchOptions = {
      ...config.watchOptions,
      poll: process.env.WATCHPACK_POLLING === "false" ? undefined : 1000,
      ignored: [
        "**/.npm-cache/**",
        "**/node_modules/**",
        "**/.next/**",
        "**/unity/**",
        "**/.worktrees/**",
        "**/backups/**",
        "**/test-results/**",
        "**/playwright-report/**",
        "**/docs/**",
      ],
    };

    return config;
  },
};

export default nextConfig;
