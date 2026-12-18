import type { NextConfig } from "next";

/**
 * Two build targets:
 *  - default: a Node/serverless app with the /api routes that call Fireworks.
 *  - BRIEFLOOP_STATIC=1: a static export for GitHub Pages. No server, so the app runs in
 *    local demo mode only. BRIEFLOOP_BASE_PATH sets the project-site prefix.
 */
const isStatic = process.env.BRIEFLOOP_STATIC === "1";
const basePath = (process.env.BRIEFLOOP_BASE_PATH ?? "").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(isStatic ? { output: "export" as const, trailingSlash: true, images: { unoptimized: true } } : {}),
  ...(basePath ? { basePath } : {}),
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
    NEXT_PUBLIC_STATIC_EXPORT: isStatic ? "1" : "",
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
