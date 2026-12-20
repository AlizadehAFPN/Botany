import path from "node:path";
import type { NextConfig } from "next";

/**
 * The panel compiles courses with packages/content-core, the same code the importer and the
 * server use, so the build reaches one folder up: the repository root is the build root.
 */
const repoRoot = path.join(__dirname, "..");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingRoot: repoRoot,
  turbopack: {
    root: repoRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  poweredByHeader: false,
  experimental: {
    // Course images are sent through a Server Action; the browser keeps them under 4 MB
    // (lib/image-prepare.ts), within the 4.5 MB a Vercel function accepts.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
};

export default nextConfig;
