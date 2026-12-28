/**
 * Where the app's own files live. The website serves them from the domain root.
 * MakerLab serves each release from a versioned folder and has no server code,
 * so that build uses relative URLs and ready-made packs (see vite.config.ts).
 */
export const MAKERLAB_BUILD = process.env.MAKERLAB === "1";

/** Whether tools that change files in the checkout are shown. Their API checks this again (lib/localOnly.ts). */
export const canAuthor = () => !MAKERLAB_BUILD && process.env.NODE_ENV === "development" && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);

/** URL of a file in public/, given as "/folder/file". Works on the page and in workers. */
export function asset(path: string) {
  if (!MAKERLAB_BUILD) return path;
  // Workers sit one folder below the page, both in development (lib/) and in the build (assets/).
  const page = typeof document === "undefined" ? new URL("../", self.location.href).href : document.baseURI;
  return new URL("." + path, page).href;
}

/** Read a gzipped JSON pack written by the MakerLab build. */
export async function loadPack<T>(name: "emoji" | "kit", signal?: AbortSignal): Promise<T> {
  const response = await fetch(asset(`/packs/${name}.bin`), { signal });
  if (!response.ok || !response.body) throw new Error(`Could not load the ${name} pack`);
  return new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
}
