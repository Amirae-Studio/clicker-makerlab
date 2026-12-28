import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER, PHASE_PRODUCTION_BUILD } from "next/constants";
import { copyFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  outputFileTracingIncludes: { "/api/starter-kits": ["./starter-kits/*.json"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER || phase === PHASE_PRODUCTION_BUILD) {
    // Serve individual SVGs locally without bundling the whole collection into the editor.
    const source = join(process.cwd(), "node_modules/twemoji-svg/dist");
    const dest = join(process.cwd(), "public/twemoji");
    mkdirSync(dest, { recursive: true });
    for (const file of readdirSync(source)) {
      if (!file.endsWith(".svg")) continue;
      const from = join(source, file);
      // Normalise optional emoji presentation selectors in joined sequences.
      const to = join(dest, file.replaceAll("-fe0f", ""));
      const existing = statSync(to, { throwIfNoEntry: false });
      if (!existing || existing.mtimeMs < statSync(from).mtimeMs) copyFileSync(from, to);
    }
  }
  // Files named *.dev.tsx and *.dev.ts are authoring tools. Other builds don't see them, so they can't be published.
  return phase === PHASE_DEVELOPMENT_SERVER
    ? { ...nextConfig, pageExtensions: ["dev.tsx", "dev.ts", "tsx", "ts", "jsx", "js"] } : nextConfig;
}
