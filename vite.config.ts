/** The MakerLab build. The website itself is built by Next.js. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { GET } from "./app/api/starter-kits/route";

const root = fileURLToPath(new URL(".", import.meta.url));

/** Same list the website's API returns. */
const kit = async () => (await GET()).text();

/** Four thousand small SVGs: 10 MB as files, under 2 MB as one pack. */
function emoji() {
  const folder = join(root, "node_modules/twemoji-svg/dist");
  return JSON.stringify(Object.fromEntries(readdirSync(folder).filter((f) => f.endsWith(".svg"))
    .map((f) => [f.slice(0, -4).replaceAll("-fe0f", ""), readFileSync(join(folder, f), "utf8")])));
}

const packs: Record<string, () => string | Promise<string>> = { emoji, kit };
const pack = async (name: string) => gzipSync(await packs[name](), { level: 9 });

/** Replaces the server route with static packs (lib/assets.ts reads them) and ships only the public files in use. */
function staticAssets(): Plugin {
  return {
    name: "clicker:static-assets",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const name = /^\/packs\/(\w+)\.bin$/.exec(req.url?.split("?")[0] ?? "")?.[1];
        if (!name || !Object.hasOwn(packs, name)) return next();
        try { res.end(await pack(name)); } catch (error) { next(error); }
      });
    },
    async generateBundle() {
      for (const name of Object.keys(packs)) this.emitFile({ type: "asset", fileName: `packs/${name}.bin`, source: await pack(name) });
      for (const folder of ["models", "starters", "options"]) {
        for (const f of readdirSync(join(root, "public", folder), { recursive: true, withFileTypes: true })) {
          if (!f.isFile() || f.name.startsWith(".")) continue;
          const path = join(f.parentPath, f.name);
          this.emitFile({ type: "asset", fileName: path.slice(join(root, "public/").length), source: readFileSync(path) });
        }
      }
      this.emitFile({ type: "asset", fileName: "emojibase-license.txt", source: readFileSync(join(root, "public/emojibase-license.txt")) });
    },
  };
}

export default defineConfig(({ command }) => ({
  base: "./", // MakerLab serves each release from its own versioned folder
  publicDir: command === "build" ? false : "public",
  plugins: [react(), tailwindcss(), staticAssets()],
  define: { "process.env.MAKERLAB": JSON.stringify("1") },
  resolve: {
    alias: {
      "@": root.replace(/\/$/, ""),
      "next/dynamic": join(root, "makerlab/shims/dynamic.tsx"),
      "next/image": join(root, "makerlab/shims/image.tsx"),
    },
  },
  worker: { format: "es" },
  server: { port: 5174, strictPort: true }, // matches entryUrl in makerlab/config.local.json
  build: { outDir: "dist", chunkSizeWarningLimit: 1500 },
}));
