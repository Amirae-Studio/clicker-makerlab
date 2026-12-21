import { DEFAULT_DESIGN, uid, type Artwork, type Design, type ProjectModel, type ProjectSnapshot } from "./types";

export type NormalizedSnapshot<T extends ProjectSnapshot = ProjectSnapshot> = T & {
  models: ProjectModel[];
  activeModelId: string;
};

function cloneValue<T>(value: T): T {
  if (typeof structuredClone === "function") {
    return structuredClone(value);
  }
  return JSON.parse(JSON.stringify(value)) as T;
}

/** Create a new ProjectModel with sensible defaults. */
export function createProjectModel(opts?: {
  id?: string;
  name?: string;
  design?: Design;
  art?: Artwork | null;
}): ProjectModel {
  return {
    id: opts?.id ?? uid(),
    name: opts?.name ?? "Model 1",
    design: opts?.design ?? cloneValue(DEFAULT_DESIGN),
    art: opts?.art ?? null,
  };
}

/**
 * Ensure a snapshot has a non-empty `models` array and a valid `activeModelId`,
 * keeping top-level `design` and `art` aligned with the active model.
 */
export function normalizeSnapshot<T extends ProjectSnapshot>(snapshot: T): NormalizedSnapshot<T> {
  const existing = snapshot.models;
  if (!existing || existing.length === 0) {
    const model = createProjectModel({
      id: snapshot.activeModelId || "model-1",
      name: "Model 1",
      design: snapshot.design,
      art: snapshot.art,
    });
    return {
      ...snapshot,
      design: model.design,
      art: model.art,
      models: [model],
      activeModelId: model.id,
    };
  }

  const active = existing.find((m) => m.id === snapshot.activeModelId) ?? existing[0];
  return {
    ...snapshot,
    design: active.design,
    art: active.art,
    models: existing,
    activeModelId: active.id,
  };
}

/** Return the currently active ProjectModel from a snapshot. */
export function getActiveModel(snapshot: ProjectSnapshot): ProjectModel {
  const norm = normalizeSnapshot(snapshot);
  return norm.models.find((m) => m.id === norm.activeModelId) ?? norm.models[0];
}

/**
 * Update a specific model in a snapshot by id. If the updated model is active,
 * top-level `design` and `art` are updated to match.
 */
export function updateModelInSnapshot<T extends ProjectSnapshot>(
  snapshot: T,
  modelId: string,
  updater: (model: ProjectModel) => ProjectModel,
): NormalizedSnapshot<T> {
  const norm = normalizeSnapshot(snapshot);
  let changed = false;
  let nextActive: ProjectModel | undefined;

  const models = norm.models.map((m) => {
    if (m.id !== modelId) return m;
    const updated = updater(m);
    if (updated !== m) changed = true;
    if (m.id === norm.activeModelId) nextActive = updated;
    return updated;
  });

  if (!changed) return norm;

  return {
    ...norm,
    models,
    design: nextActive ? nextActive.design : norm.design,
    art: nextActive ? nextActive.art : norm.art,
  };
}

/** Switch the active model in a snapshot and sync top-level `design` and `art`. */
export function switchActiveModel<T extends ProjectSnapshot>(
  snapshot: T,
  modelId: string,
): NormalizedSnapshot<T> {
  const norm = normalizeSnapshot(snapshot);
  const target = norm.models.find((m) => m.id === modelId);
  if (!target || target.id === norm.activeModelId) return norm;

  return {
    ...norm,
    activeModelId: target.id,
    design: target.design,
    art: target.art,
  };
}

/** Append a new model to the snapshot, optionally activating it (default true). */
export function addModelToSnapshot<T extends ProjectSnapshot>(
  snapshot: T,
  model?: Partial<ProjectModel>,
  activate = true,
): NormalizedSnapshot<T> {
  const norm = normalizeSnapshot(snapshot);
  const created = createProjectModel({
    id: model?.id,
    name: model?.name ?? `Model ${norm.models.length + 1}`,
    design: model?.design ?? cloneValue(DEFAULT_DESIGN),
    art: model?.art ?? null,
  });

  const models = [...norm.models, created];
  return {
    ...norm,
    models,
    activeModelId: activate ? created.id : norm.activeModelId,
    design: activate ? created.design : norm.design,
    art: activate ? created.art : norm.art,
  };
}

/** Deep-clone an existing model (or the active model) and insert it into the snapshot. */
export function duplicateModelInSnapshot<T extends ProjectSnapshot>(
  snapshot: T,
  modelId?: string,
  activate = true,
): NormalizedSnapshot<T> {
  const norm = normalizeSnapshot(snapshot);
  const idx = modelId
    ? norm.models.findIndex((m) => m.id === modelId)
    : norm.models.findIndex((m) => m.id === norm.activeModelId);
  if (idx < 0) return norm;

  const source = norm.models[idx];
  const copy: ProjectModel = {
    id: uid(),
    name: `${source.name} Copy`,
    design: cloneValue(source.design),
    art: source.art ? cloneValue(source.art) : null,
  };

  const models = [
    ...norm.models.slice(0, idx + 1),
    copy,
    ...norm.models.slice(idx + 1),
  ];

  return {
    ...norm,
    models,
    activeModelId: activate ? copy.id : norm.activeModelId,
    design: activate ? copy.design : norm.design,
    art: activate ? copy.art : norm.art,
  };
}

/**
 * Remove a model from the snapshot. Refuses to remove the last remaining model.
 * If the active model is removed, activates an adjacent model.
 */
export function removeModelFromSnapshot<T extends ProjectSnapshot>(
  snapshot: T,
  modelId: string,
): NormalizedSnapshot<T> {
  const norm = normalizeSnapshot(snapshot);
  if (norm.models.length <= 1) return norm;

  const idx = norm.models.findIndex((m) => m.id === modelId);
  if (idx < 0) return norm;

  const models = norm.models.filter((m) => m.id !== modelId);
  if (norm.activeModelId !== modelId) {
    return { ...norm, models };
  }

  const next = models[Math.min(idx, models.length - 1)];
  return {
    ...norm,
    models,
    activeModelId: next.id,
    design: next.design,
    art: next.art,
  };
}
