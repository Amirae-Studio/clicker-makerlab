import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readKitItem, type KitItem } from "../../../lib/starterKits";

const folder = join(process.cwd(), "starter-kits");

// These temporary authoring controls modify the checkout. Never enable them on a public build.
function canEdit(request: Request) {
  const host = request.headers.get("host");
  const origin = request.headers.get("origin");
  return process.env.NODE_ENV === "development" && !!host &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) &&
    (origin === `http://${host}` || origin === `https://${host}`);
}

async function files() {
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    return entries.filter(e => e.isFile() && /\.json$/i.test(e.name)).map(e => e.name).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function readItem(id: string): Promise<KitItem | null> {
  try {
    const data = JSON.parse(await readFile(join(folder, id), "utf8"));
    const item = readKitItem(data, id.replace(/(\.makerlab)?\.json$/i, ""));
    return item && { id, ...item };
  } catch {
    // A malformed or partially copied file should not hide the rest of the gallery.
    return null;
  }
}

export async function GET(request: Request) {
  const gallery = new URL(request.url).searchParams.get("gallery");
  const items = await Promise.all((await files()).map(readItem));
  // Avoid sending complete projects and their original images to the sticker picker.
  const visible = items.filter(item => item && (!gallery || ("svg" in item ? "stickers" : "kit") === gallery));
  return Response.json(visible, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!canEdit(request)) return new Response(null, { status: 403 });
  const project = readKitItem(await request.json().catch(() => null), "my-clicker");
  if (!project || !("design" in project)) return new Response(null, { status: 400 });

  const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "");
  const id = `${slug || "clicker"}-${randomUUID().slice(0, 8)}.json`;
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, id), JSON.stringify(project, null, 2) + "\n", { flag: "wx" });
  return Response.json({ id }, { status: 201 });
}

export async function DELETE(request: Request) {
  if (!canEdit(request)) return new Response(null, { status: 403 });
  const id = new URL(request.url).searchParams.get("id");
  // Only remove an existing gallery file, never a client-supplied path or a symlink.
  if (!id || !(await files()).includes(id) || !await readItem(id)) return new Response(null, { status: 404 });
  await unlink(join(folder, id));
  return new Response(null, { status: 204 });
}
