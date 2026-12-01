import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Keep the dev badge away from the navigation rail's theme switch.
  devIndicators: { position: "bottom-right" },
  partialPrefetching: true,
  // Loaded from node_modules at runtime: it finds its engine files relative to itself.
  serverExternalPackages: ["stockfish"],
  // Pages that were hubs before the full menu (PLAN-3 phase 19): old links still land somewhere sensible.
  async redirects() {
    return [
      { source: "/train", destination: "/", permanent: true },
      { source: "/learn/prep", destination: "/learn/repertoire", permanent: true },
    ];
  },
  // Cross-origin isolation lets the multi-threaded Stockfish build run.
  // "credentialless" keeps third-party resources loading; browsers without
  // support fall back to the single-threaded engine automatically.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
          { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
        ],
      },
    ];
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
