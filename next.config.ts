import { prepareVTracer } from "./lib/prepare-vtracer";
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
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default function config(phase: string) {
  if (phase === PHASE_DEVELOPMENT_SERVER || phase === PHASE_PRODUCTION_BUILD) {
    prepareVTracer(process.cwd());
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
  return nextConfig;
}
