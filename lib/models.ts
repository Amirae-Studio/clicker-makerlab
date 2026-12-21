import * as THREE from "three";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";
import { prepareRecess } from "./recessedLid";
import { createProjectModel, normalizeSnapshot, type NormalizedSnapshot } from "./project";
import { migrateDesign, uid, type Artwork, type Design, type ProjectModel, type ProjectSnapshot } from "./types";

/** The supplied clicker mechanism parts (public/models). */
export interface MechModels {
  socket: THREE.BufferGeometry;   // clicker-base: 24×24×18 MX switch socket
  dome: THREE.BufferGeometry;     // clicker-top: 18×18×10 cup keycap with cross hole
  slimSocket: THREE.BufferGeometry; // clicker-base2: switch-shaped hole, cut out of the stem-set socket
  recess: THREE.BufferGeometry; // clicker-top3: recessed cross and housing pocket
  stem: THREE.BufferGeometry;     // clicker-top2: 6 mm cross-stem plug
}

const FILES: Record<keyof MechModels, string> = {
  socket: "/models/clicker-base.stl",
  dome: "/models/clicker-top.stl",
  slimSocket: "/models/clicker-base2.stl",
  recess: "/models/clicker-top3.stl",
  stem: "/models/clicker-top2.stl",
};

let pending: Promise<MechModels> | null = null;

/** Load every part, centred on x/y with its lowest point at z = 0. */
export function loadModels(): Promise<MechModels> {
  pending ??= (async () => {
    const loader = new STLLoader();
    const out = {} as MechModels;
    await Promise.all((Object.keys(FILES) as (keyof MechModels)[]).map(async (k) => {
      const response = await fetch(FILES[k]);
      if (!response.ok) throw new Error(`Could not load ${FILES[k]}`);
      const g = loader.parse(await response.arrayBuffer());
      g.computeBoundingBox();
      const b = g.boundingBox!;
      g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -b.min.z);
      if (k === "recess") prepareRecess(g);
      g.deleteAttribute("normal");
      g.computeVertexNormals();
      out[k] = g;
    }));
    return out;
  })();
  return pending;
}

/** Height of a part (mm). */
export const heightOf = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!.max.z - g.boundingBox!.min.z; };

export interface ProjectFileV1 {
  v: 1;
  name: string;
  design: Design;
  art: Artwork | null;
}

export interface ProjectFileV2 {
  v: 2;
  name: string;
  activeModelId: string;
  models: ProjectModel[];
}

export type ProjectFile = ProjectFileV1 | ProjectFileV2;

export interface LoadedProjectFile {
  version: 1 | 2;
  name: string;
  snapshot: NormalizedSnapshot;
}

/** Serialize a project snapshot to the v2 multi-model `.makerlab.json` format. */
export function serializeProjectFile(name: string, snapshot: ProjectSnapshot): ProjectFileV2 {
  const norm = normalizeSnapshot(snapshot);
  return {
    v: 2,
    name,
    activeModelId: norm.activeModelId,
    models: norm.models,
  };
}

/**
 * Parse a `.makerlab.json` payload (string or object), supporting both
 * v2 multi-model projects and v1 single-model projects.
 */
export function parseProjectFile(input: unknown): LoadedProjectFile {
  const raw = typeof input === "string" ? (JSON.parse(input) as unknown) : input;
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid project file: expected a JSON object.");
  }
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === "string" && obj.name.trim() ? obj.name : "clicker";

  if (obj.v === 2 && Array.isArray(obj.models) && obj.models.length > 0) {
    const models: ProjectModel[] = obj.models.map((item, idx) => {
      const m = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
      return createProjectModel({
        id: typeof m.id === "string" && m.id ? m.id : uid(),
        name: typeof m.name === "string" && m.name.trim() ? m.name : `Model ${idx + 1}`,
        design: migrateDesign(m.design as Partial<Design> | undefined),
        art: (m.art as Artwork | null | undefined) ?? null,
      });
    });
    const activeModelId =
      typeof obj.activeModelId === "string" && models.some((m) => m.id === obj.activeModelId)
        ? obj.activeModelId
        : models[0].id;
    const active = models.find((m) => m.id === activeModelId) ?? models[0];
    return {
      version: 2,
      name,
      snapshot: normalizeSnapshot({
        design: active.design,
        art: active.art,
        models,
        activeModelId,
      }),
    };
  }

  if (obj.v === 1 || "design" in obj) {
    const design = migrateDesign(obj.design as Partial<Design> | undefined);
    const art = (obj.art as Artwork | null | undefined) ?? null;
    return {
      version: 1,
      name,
      snapshot: normalizeSnapshot({ design, art }),
    };
  }

  throw new Error("Unsupported project file format.");
}
