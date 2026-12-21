import {
  normalizeSnapshot,
  updateModelInSnapshot,
  type NormalizedSnapshot,
} from "./project";
import type {
  ApplyScope,
  Artwork,
  Design,
  ElementOverride,
  ElementTransform,
  MaterialProps,
  PieceEdit,
  ProjectModel,
  ProjectSnapshot,
  SelectedElement,
  TextItem,
} from "./types";

export interface PropertyPatch {
  color?: string;
  material?: Partial<MaterialProps>;
  size?: number;
  designSize?: number;
  artScale?: number;
  scale?: number | { x?: number; y?: number; z?: number };
  rotation?: { x?: number; y?: number; z?: number };
  position?: { x?: number; y?: number; z?: number };
  transform?: Partial<ElementTransform>;
  lift?: number;
  hide?: boolean;
  reset?: boolean;
}

export interface MatchCounts {
  element: 1;
  model: number;
  allModels: number;
}

const DESIGN_COLOR_KEYS = new Set<keyof Design["colors"]>([
  "shell",
  "lid",
  "band",
  "charm",
  "cap",
  "stem",
  "plate",
  "detail",
  "accent",
  "cream",
  "trim",
]);

function isColorKey(key: string): key is keyof Design["colors"] {
  return DESIGN_COLOR_KEYS.has(key as keyof Design["colors"]);
}

function hasSafeSemanticKey(selected: SelectedElement): boolean {
  const st = selected.semanticType.trim();
  const mk = selected.matchKey.trim();
  return st.length > 0 && mk.length > 0 && st !== "unknown" && mk !== "unknown";
}

function mergeMaterial(
  existing: MaterialProps | undefined,
  patch: Partial<MaterialProps> | undefined,
): MaterialProps | undefined {
  if (!patch) return existing;
  const next: MaterialProps = { ...(existing ?? {}), ...patch };
  for (const k of Object.keys(next) as (keyof MaterialProps)[]) {
    if (next[k] === undefined) delete next[k];
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function mergeTransform(
  existing: ElementTransform | undefined,
  patch: PropertyPatch,
  includeSizeAsScale = true,
): ElementTransform | undefined {
  const hasTransformPatch =
    patch.transform !== undefined ||
    patch.scale !== undefined ||
    (includeSizeAsScale && patch.size !== undefined) ||
    patch.rotation !== undefined ||
    patch.position !== undefined;

  if (!hasTransformPatch) return existing;

  const next: ElementTransform = { ...(existing ?? {}), ...(patch.transform ?? {}) };

  if (patch.scale !== undefined) {
    if (typeof patch.scale === "number") {
      next.scale = patch.scale;
    } else {
      if (patch.scale.x !== undefined) next.scaleX = patch.scale.x;
      if (patch.scale.y !== undefined) next.scaleY = patch.scale.y;
      if (patch.scale.z !== undefined) next.scaleZ = patch.scale.z;
    }
  } else if (includeSizeAsScale && patch.size !== undefined) {
    next.scale = patch.size;
  }

  if (patch.rotation) {
    if (patch.rotation.x !== undefined) next.rotX = patch.rotation.x;
    if (patch.rotation.y !== undefined) next.rotY = patch.rotation.y;
    if (patch.rotation.z !== undefined) next.rotZ = patch.rotation.z;
  }

  if (patch.position) {
    if (patch.position.x !== undefined) next.posX = patch.position.x;
    if (patch.position.y !== undefined) next.posY = patch.position.y;
    if (patch.position.z !== undefined) next.posZ = patch.position.z;
  }

  for (const k of Object.keys(next) as (keyof ElementTransform)[]) {
    if (next[k] === undefined) delete next[k];
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function applyPatchToOverride(
  existing: ElementOverride | undefined,
  patch: PropertyPatch,
): ElementOverride | undefined {
  if (patch.reset) return undefined;

  const next: ElementOverride = { ...(existing ?? {}) };
  if (patch.color !== undefined) next.color = patch.color;
  if (patch.lift !== undefined) next.lift = patch.lift;
  if (patch.hide !== undefined) next.hide = patch.hide;

  const material = mergeMaterial(next.material, patch.material);
  if (material) next.material = material;
  else delete next.material;

  const transform = mergeTransform(next.transform, patch, true);
  if (transform) next.transform = transform;
  else delete next.transform;

  return Object.keys(next).length > 0 ? next : undefined;
}

function isSameArtworkIdentity(a: Artwork | null, b: Artwork | null): boolean {
  if (!a || !b) return false;
  if (a.source !== b.source) return false;
  if (a.twemoji || b.twemoji) {
    return Boolean(a.twemoji && b.twemoji && a.twemoji === b.twemoji);
  }
  return a.name === b.name || a.quantId === b.quantId;
}

function getTextSurfaceForSelected(
  sourceModel: ProjectModel,
  selected: SelectedElement,
): "lid" | "underside" | undefined {
  if (selected.textId) {
    const found = sourceModel.design.texts.find((t) => t.id === selected.textId);
    if (found) return found.surface;
  }
  if (selected.matchKey.includes("underside")) return "underside";
  if (selected.matchKey.includes("lid")) return "lid";
  return undefined;
}

function modelMatchesSelected(
  model: ProjectModel,
  sourceModel: ProjectModel,
  selected: SelectedElement,
): boolean {
  if (model.id === sourceModel.id) return true;
  if (!hasSafeSemanticKey(selected)) return false;

  if (selected.artRef) {
    if (!isSameArtworkIdentity(sourceModel.art, model.art)) return false;
    return Boolean(model.art?.layers.some((l) => l.idx === selected.artRef!.idx));
  }

  if (selected.textId || selected.semanticType === "text") {
    const surface = getTextSurfaceForSelected(sourceModel, selected);
    if (!surface) return false;
    return model.design.texts.some((t) => t.surface === surface);
  }

  if (selected.semanticType.startsWith("sculpt")) {
    return (
      sourceModel.design.starter !== null &&
      model.design.starter === sourceModel.design.starter
    );
  }

  if (selected.partKey === "band") return model.design.shell.band;
  if (selected.partKey === "charm") return model.design.charm.on;

  return true;
}

function countTargetsInModel(
  model: ProjectModel,
  sourceModel: ProjectModel,
  selected: SelectedElement,
): number {
  if (!modelMatchesSelected(model, sourceModel, selected)) return 0;

  if (selected.artRef && model.art) {
    const idx = selected.artRef.idx;
    const pieceCount = (model.art.pieces ?? []).filter((p) => p.idx === idx).length;
    return Math.max(1, pieceCount);
  }

  if (selected.textId || selected.semanticType === "text") {
    const surface = getTextSurfaceForSelected(sourceModel, selected);
    if (!surface) return model.id === sourceModel.id ? 1 : 0;
    return model.design.texts.filter((t) => t.surface === surface).length;
  }

  return 1;
}

/**
 * Count how many targets would be affected at each scope level
 * (`element`, `model`, `allModels`) so the UI can decide when to show
 * the scope selector.
 */
export function countMatchingTargets(
  snapshot: ProjectSnapshot,
  selected: SelectedElement | null | undefined,
): MatchCounts {
  if (!selected) return { element: 1, model: 1, allModels: 1 };

  const norm = normalizeSnapshot(snapshot);
  const sourceModel =
    norm.models.find((m) => m.id === selected.modelId) ??
    norm.models.find((m) => m.id === norm.activeModelId) ??
    norm.models[0];

  if (!hasSafeSemanticKey(selected)) {
    return { element: 1, model: 1, allModels: 1 };
  }

  const modelCount = Math.max(1, countTargetsInModel(sourceModel, sourceModel, selected));
  let allModelsCount = 0;
  for (const m of norm.models) {
    allModelsCount += countTargetsInModel(m, sourceModel, selected);
  }

  return {
    element: 1,
    model: modelCount,
    allModels: Math.max(modelCount, allModelsCount),
  };
}

function patchPieceEdit(piece: PieceEdit, patch: PropertyPatch): PieceEdit {
  if (patch.reset) {
    const { idx, x, y } = piece;
    return { idx, x, y };
  }

  const next: PieceEdit = { ...piece };
  if (patch.color !== undefined) next.color = patch.color;
  if (patch.lift !== undefined) next.lift = patch.lift;
  if (patch.hide !== undefined) next.hide = patch.hide;

  const material = mergeMaterial(next.material, patch.material);
  if (material) next.material = material;
  else delete next.material;

  const transform = mergeTransform(next.transform, patch, true);
  if (transform) next.transform = transform;
  else delete next.transform;

  return next;
}

function patchTextItem(item: TextItem, patch: PropertyPatch): TextItem {
  if (patch.reset) {
    const next = { ...item };
    delete next.material;
    delete next.transform;
    return next;
  }

  const next: TextItem = { ...item };
  if (patch.color !== undefined) next.color = patch.color;
  if (patch.size !== undefined) next.size = patch.size;
  if (patch.lift !== undefined) next.height = patch.lift;
  if (patch.rotation?.z !== undefined) next.rot = patch.rotation.z;
  if (patch.position?.x !== undefined) next.x = patch.position.x;
  if (patch.position?.y !== undefined) next.y = patch.position.y;

  const material = mergeMaterial(next.material, patch.material);
  if (material) next.material = material;
  else delete next.material;

  const transform = mergeTransform(next.transform, patch, false);
  if (transform) next.transform = transform;
  else delete next.transform;

  return next;
}

function applyPatchToModel(
  model: ProjectModel,
  sourceModel: ProjectModel,
  selected: SelectedElement,
  scope: ApplyScope,
  patch: PropertyPatch,
): ProjectModel {
  let design = model.design;
  let art = model.art;

  if (!patch.reset && (patch.designSize !== undefined || patch.artScale !== undefined)) {
    design = {
      ...design,
      shape: {
        ...design.shape,
        ...(patch.designSize !== undefined ? { size: patch.designSize } : {}),
        ...(patch.artScale !== undefined ? { artScale: patch.artScale } : {}),
      },
    };
  }

  const setOverride = (key: string) => {
    const curOverrides = design.elementOverrides ?? {};
    const updated = applyPatchToOverride(curOverrides[key], patch);
    const nextOverrides = { ...curOverrides };
    if (updated) nextOverrides[key] = updated;
    else delete nextOverrides[key];
    design = {
      ...design,
      elementOverrides: Object.keys(nextOverrides).length > 0 ? nextOverrides : undefined,
    };
  };

  if (selected.artRef && art) {
    const { idx, piece } = selected.artRef;

    if (scope === "element") {
      setOverride(selected.partKey);
      if (art.pieces && art.pieces[piece] && art.pieces[piece].idx === idx) {
        const nextPieces = art.pieces.map((p, i) => (i === piece ? patchPieceEdit(p, patch) : p));
        art = { ...art, pieces: nextPieces };
      }
      return { ...model, design, art };
    }

    // "model" or "all-models": update layer-level recolor/lift + matching pieces + override
    setOverride(selected.partKey);
    const nextRecolor = { ...art.recolor };
    const nextLift = { ...art.lift };

    if (patch.reset) {
      delete nextRecolor[idx];
      delete nextLift[idx];
    } else {
      if (patch.color !== undefined) nextRecolor[idx] = patch.color;
      if (patch.lift !== undefined) nextLift[idx] = patch.lift;
    }

    const nextPieces = art.pieces
      ? art.pieces.map((p) => (p.idx === idx ? patchPieceEdit(p, patch) : p))
      : undefined;

    art = {
      ...art,
      recolor: nextRecolor,
      lift: nextLift,
      ...(nextPieces ? { pieces: nextPieces } : {}),
    };
    return { ...model, design, art };
  }

  if (selected.textId || selected.semanticType === "text") {
    const surface = getTextSurfaceForSelected(sourceModel, selected);
    setOverride(selected.partKey);

    const nextTexts = design.texts.map((t) => {
      const matches =
        scope === "element"
          ? t.id === selected.textId
          : surface !== undefined
            ? t.surface === surface
            : t.id === selected.textId;
      return matches ? patchTextItem(t, patch) : t;
    });

    design = { ...design, texts: nextTexts };
    return { ...model, design, art };
  }

  // Structural / starter / sculpt part
  setOverride(selected.partKey);
  if (!patch.reset && patch.color !== undefined && isColorKey(selected.partKey)) {
    design = {
      ...design,
      colors: {
        ...design.colors,
        [selected.partKey]: patch.color,
      },
    };
  }

  return { ...model, design, art };
}

/**
 * Apply a property patch to the selected element across `"element"`, `"model"`,
 * or `"all-models"` scope, falling back safely to `"element"` if no safe
 * semantic match exists.
 */
export function applyPropertyWithScope<T extends ProjectSnapshot>(
  snapshot: T,
  selected: SelectedElement | null | undefined,
  scope: ApplyScope,
  patch: PropertyPatch,
): NormalizedSnapshot<T> {
  const norm = normalizeSnapshot(snapshot);
  if (!selected) return norm;

  const effectivePatch: PropertyPatch =
    selected.partKey === "socket"
      ? {
          color: patch.color,
          material: patch.material,
          hide: patch.hide,
          reset: patch.reset,
        }
      : patch;

  const effectiveScope: ApplyScope = hasSafeSemanticKey(selected) ? scope : "element";
  const sourceModel =
    norm.models.find((m) => m.id === selected.modelId) ??
    norm.models.find((m) => m.id === norm.activeModelId) ??
    norm.models[0];

  if (effectiveScope !== "all-models") {
    return updateModelInSnapshot(norm, sourceModel.id, (m) =>
      applyPatchToModel(m, sourceModel, selected, effectiveScope, effectivePatch),
    );
  }

  let next = norm;
  for (const m of norm.models) {
    if (!modelMatchesSelected(m, sourceModel, selected)) continue;
    next = updateModelInSnapshot(next, m.id, (cur) =>
      applyPatchToModel(cur, sourceModel, selected, "all-models", effectivePatch),
    );
  }
  return next;
}
