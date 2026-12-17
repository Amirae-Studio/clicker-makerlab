"use client";
import type { Design } from "./types";
import type { Texture, ShellOpts } from "./shell";

/** Safety state for a single parameter */
export type SafetyState = "normal" | "warning" | "error";

/** Result of validating a single parameter */
export interface ParamValidation {
  state: SafetyState;
  message: string;
  /** Suggested safe value if in error state */
  safeValue?: number;
}

/** Complete validation result for all geometry-affecting parameters */
export interface ValidationResult {
  /** Overall state: "normal" if all normal, "warning" if any warning and no errors, "error" if any error */
  overall: SafetyState;
  /** Per-parameter validation results */
  params: Record<string, ParamValidation>;
  /** Estimated vertex count if built with current params */
  estimatedVertices: number;
  /** Estimated face count if built with current params */
  estimatedFaces: number;
  /** Whether the build would exceed the hard vertex limit */
  exceedsVertexLimit: boolean;
}

/** Hard limits that must never be exceeded */
export const HARD_LIMITS = {
  /** Maximum vertices allowed in a single geometry build */
  MAX_VERTICES: 500_000,
  /** Maximum faces allowed in a single geometry build */
  MAX_FACES: 250_000,
  /** Minimum wall thickness for printability (mm) */
  MIN_WALL_THICKNESS: 0.8,
  /** Maximum wall thickness (mm) */
  MAX_WALL_THICKNESS: 10,
  /** Minimum shell diameter (mm) */
  MIN_SHELL_DIA: 10,
  /** Maximum shell diameter (mm) */
  MAX_SHELL_DIA: 200,
  /** Minimum extra height (mm) */
  MIN_EXTRA_HEIGHT: 0,
  /** Maximum extra height (mm) */
  MAX_EXTRA_HEIGHT: 50,
  /** Minimum soft edge radius (mm) */
  MIN_SOFT_EDGE: 0,
  /** Maximum soft edge radius (mm) */
  MAX_SOFT_EDGE: 5,
} as const;

/** Texture-specific parameter ranges and validation rules */
export interface TextureLimits {
  /** Pattern depth/amplitude range (mm) */
  depth: { min: number; max: number; warningThreshold: number };
  /** Pattern period/repeat spacing range (mm) */
  period: { min: number; max: number; warningThreshold: number };
  /** Twist factor range (for swirl and similar) */
  twist?: { min: number; max: number; warningThreshold: number };
  /** Number of rows (for custom/brick patterns) */
  rows?: { min: number; max: number; warningThreshold: number };
  /** Whether this texture varies with height (affects vertex count) */
  variesUp: boolean;
  /** Base vertex multiplier for this texture type */
  vertexMultiplier: number;
}

/** Texture-specific limits derived from UI slider ranges and geometry behavior */
export const TEXTURE_LIMITS: Record<Texture, TextureLimits> = {
  smooth: {
    depth: { min: 0, max: 0, warningThreshold: 0 },
    period: { min: 0, max: 0, warningThreshold: 0 },
    variesUp: false,
    vertexMultiplier: 1.0,
  },
  fluted: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    variesUp: true,
    vertexMultiplier: 1.8,
  },
  scallop: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    variesUp: true,
    vertexMultiplier: 2.0,
  },
  swirl: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    twist: { min: -3, max: 3, warningThreshold: 2.5 },
    variesUp: true,
    vertexMultiplier: 2.2,
  },
  rings: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    variesUp: true,
    vertexMultiplier: 1.5,
  },
  knurl: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    variesUp: true,
    vertexMultiplier: 2.5,
  },
  bubbles: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    variesUp: true,
    vertexMultiplier: 3.0,
  },
  bricks: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    rows: { min: 0, max: 8, warningThreshold: 6 },
    variesUp: true,
    vertexMultiplier: 2.8,
  },
  quilt: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    variesUp: true,
    vertexMultiplier: 2.5,
  },
  zigzag: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    variesUp: true,
    vertexMultiplier: 2.2,
  },
  waves: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    variesUp: true,
    vertexMultiplier: 2.0,
  },
  pleats: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 14, warningThreshold: 2 },
    variesUp: true,
    vertexMultiplier: 1.8,
  },
  custom: {
    depth: { min: 0.2, max: 2, warningThreshold: 1.6 },
    period: { min: 1.5, max: 40, warningThreshold: 5 },
    rows: { min: 0, max: 8, warningThreshold: 6 },
    variesUp: true,
    vertexMultiplier: 3.5,
  },
};

/** Fallback limits for unknown textures */
const FALLBACK_TEXTURE_LIMITS: TextureLimits = {
  depth: { min: 0, max: 2, warningThreshold: 1.6 },
  period: { min: 0.5, max: 20, warningThreshold: 2 },
  variesUp: false,
  vertexMultiplier: 1.0,
};

/** Shape complexity factors for vertex estimation */
export const SHAPE_COMPLEXITY: Record<string, number> = {
  traced: 1.0,
  circle: 1.0,
  squircle: 1.1,
  heart: 1.3,
  star: 1.5,
  gem: 1.4,
  shield: 1.3,
  arch: 1.2,
  cloud: 1.4,
  flower: 1.6,
  blob: 1.3,
  egg: 1.1,
  bubble: 1.2,
  paw: 1.5,
  kitty: 1.6,
  bear: 1.5,
  drop: 1.1,
  badge: 1.3,
  leaf: 1.4,
  ticket: 1.2,
  diamond: 1.3,
  moon: 1.2,
  pill: 1.1,
  bunny: 1.6,
  chevron: 1.2,
};

/** Validate a single numeric parameter against min/max with warning threshold */
export function validateParam(
  value: number,
  limits: { min: number; max: number; warningThreshold: number },
  paramName: string,
  unit: string = "mm"
): ParamValidation {
  if (value < limits.min || value > limits.max) {
    const clamped = Math.max(limits.min, Math.min(limits.max, value));
    return {
      state: "error",
      message: `${paramName} ${value.toFixed(2)}${unit} exceeds allowed range (${limits.min}–${limits.max}${unit})`,
      safeValue: clamped,
    };
  }
  // Determine if warningThreshold is in upper or lower portion of range
  const rangeMid = (limits.min + limits.max) / 2;
  let isUpperThreshold = limits.warningThreshold > rangeMid;

  // Special case: range spans zero (min < 0 < max) and warningThreshold is negative
  // In this case, treat as upper threshold (warn when value > warningThreshold)
  // This handles cases like twist where negative warningThreshold means "approaching max negative"
  if (limits.min < 0 && limits.max > 0 && limits.warningThreshold < 0) {
    isUpperThreshold = true;
  }

  if (isUpperThreshold && value > limits.warningThreshold) {
    const msg = limits.min < 0 && limits.max > 0 && limits.warningThreshold < 0
      ? `${paramName} ${value.toFixed(2)}${unit} is approaching minimum (${limits.warningThreshold}${unit})`
      : `${paramName} ${value.toFixed(2)}${unit} is approaching maximum (${limits.warningThreshold}${unit})`;
    return {
      state: "warning",
      message: msg,
    };
  }
  if (!isUpperThreshold && value < limits.warningThreshold) {
    return {
      state: "warning",
      message: `${paramName} ${value.toFixed(2)}${unit} is approaching minimum (${limits.warningThreshold}${unit})`,
    };
  }
  return { state: "normal", message: "" };
}

/** Extended ShellOpts with extra fields used for vertex estimation */
export interface EstimationOpts extends ShellOpts {
  dia: number;
  h: number;
  reliefDepth: number;
  accentBand: boolean;
  coverSkirt: boolean;
  softEdge: number;
}

/** Map Design.shell to EstimationOpts for vertex estimation */
export function toEstimationOpts(design: Design): EstimationOpts {
  const s = design.shell;
  const shape = design.shape;
  // Estimate height from shape size + extra
  const height = shape.size + s.extra;
  const customKind = s.custom?.kind ?? "none";
  const customRows = s.custom?.rows ?? 0;

  return {
    height,
    wall: s.wall,
    floor: 2, // default floor thickness
    texture: s.texture,
    depth: s.depth,
    period: s.period,
    twist: s.twist,
    soft: s.soft,
    band: s.band ? s.bandHeight : 0,
    recess: undefined,
    recessDepth: undefined,
    relief: undefined,
    tile: customKind !== "image" ? null : undefined,
    rows: customRows,
    // Extra fields used by estimation
    dia: shape.size, // approximate diameter from size
    h: height,
    reliefDepth: 0,
    accentBand: s.band,
    coverSkirt: s.skirt,
    softEdge: s.soft,
  };
}

/** Estimate vertex count for a shell build based on parameters */
export function estimateShellVertices(opts: EstimationOpts, shapeId: string): number {
  const limits = TEXTURE_LIMITS[opts.texture] ?? FALLBACK_TEXTURE_LIMITS;
  const shapeFactor = SHAPE_COMPLEXITY[shapeId] ?? 1.0;

  // Base vertices for a simple shell cylinder (perimeter segments × height segments)
  // Cap perimeter segments at 256 (typical max for 3D printing) and height segments at 128
  const perimeterSegments = Math.min(256, Math.max(64, Math.ceil((opts.dia * Math.PI) / 1.0)));
  const heightSegments = Math.min(128, Math.max(16, Math.ceil(opts.h / 1.0)));

  let baseVertices = perimeterSegments * heightSegments;

  // For smooth texture, no pattern multipliers
  if (opts.texture === "smooth") {
    // Shape complexity
    baseVertices *= shapeFactor;

    // Relief artwork adds vertices
    if (opts.reliefDepth > 0) {
      baseVertices *= 1 + opts.reliefDepth / 2;
    }

    // Accent band and cover skirt add geometry
    if (opts.accentBand) baseVertices *= 1.15;
    if (opts.coverSkirt) baseVertices *= 1.1;

    // Soft edges add bevel vertices
    if (opts.softEdge > 0) {
      baseVertices *= 1 + opts.softEdge / 5;
    }

    return Math.round(baseVertices);
  }

  // Texture multipliers
  baseVertices *= limits.vertexMultiplier;

  // Pattern detail increases vertices - cap periodFactor at reasonable max (8x)
  const periodFactor = Math.min(8, Math.max(1, 8 / Math.max(1, opts.period)));
  const depthFactor = 1 + Math.min(opts.depth, 2) / 2;
  baseVertices *= periodFactor * depthFactor;

  // Shape complexity
  baseVertices *= shapeFactor;

  // Up-reps for varying textures (chevron/swirl/etc use more height segments)
  // Cap at 4x to prevent explosion
  if (limits.variesUp) {
    const upReps = Math.max(1, Math.ceil(opts.h / Math.max(2, opts.period)));
    baseVertices *= Math.min(upReps, 4);
  }

  // Relief artwork adds vertices
  if (opts.reliefDepth > 0) {
    baseVertices *= 1 + opts.reliefDepth / 2;
  }

  // Accent band and cover skirt add geometry
  if (opts.accentBand) baseVertices *= 1.15;
  if (opts.coverSkirt) baseVertices *= 1.1;

  // Soft edges add bevel vertices
  if (opts.softEdge > 0) {
    baseVertices *= 1 + opts.softEdge / 5;
  }

  return Math.round(baseVertices);
}

/** Estimate face count (roughly vertices / 1.5 for typical manifold meshes) */
export function estimateFaces(vertices: number): number {
  return Math.round(vertices / 1.5);
}

/**
 * Centralized validation function for all shell geometry parameters.
 * Call this BEFORE any expensive geometry generation.
 */
export function validateShellGeometry(design: Design): ValidationResult {
  const s = design.shell;
  const shapeId = design.shape.id;
  const params: Record<string, ParamValidation> = {};

  // Wall thickness
  params.wallThickness = validateParam(s.wall, {
    min: HARD_LIMITS.MIN_WALL_THICKNESS,
    max: HARD_LIMITS.MAX_WALL_THICKNESS,
    warningThreshold: HARD_LIMITS.MAX_WALL_THICKNESS * 0.8,
  }, "Wall thickness");

  // Shell diameter (from shape.size)
  params.diameter = validateParam(design.shape.size, {
    min: HARD_LIMITS.MIN_SHELL_DIA,
    max: HARD_LIMITS.MAX_SHELL_DIA,
    warningThreshold: HARD_LIMITS.MAX_SHELL_DIA * 0.9,
  }, "Shell diameter");

  // Extra height
  params.extraHeight = validateParam(s.extra, {
    min: HARD_LIMITS.MIN_EXTRA_HEIGHT,
    max: HARD_LIMITS.MAX_EXTRA_HEIGHT,
    warningThreshold: HARD_LIMITS.MAX_EXTRA_HEIGHT * 0.8,
  }, "Extra height");

  // Soft edge
  params.softEdge = validateParam(s.soft, {
    min: HARD_LIMITS.MIN_SOFT_EDGE,
    max: HARD_LIMITS.MAX_SOFT_EDGE,
    warningThreshold: HARD_LIMITS.MAX_SOFT_EDGE * 0.8,
  }, "Soft edge radius");

  // Texture-specific parameters - use fallback for unknown textures
  const limits = TEXTURE_LIMITS[s.texture] ?? FALLBACK_TEXTURE_LIMITS;

  if (s.texture !== "smooth") {
    params.depth = validateParam(s.depth ?? 0, limits.depth, "Pattern depth");
    params.period = validateParam(s.period ?? 0, limits.period, "Pattern repeat");

    if (limits.twist) {
      params.twist = validateParam(s.twist ?? 0, limits.twist, "Twist factor", "");
    }
    if (limits.rows !== undefined) {
      params.rows = validateParam(s.custom?.rows ?? 0, limits.rows, "Pattern rows", "");
    }
  } else {
    // Smooth texture - no pattern params
    params.depth = { state: "normal", message: "" };
    params.period = { state: "normal", message: "" };
  }

  // Estimate vertex/face counts using ShellOpts-compatible object
  const shellOptsForEstimation = toEstimationOpts(design);
  const estimatedVertices = estimateShellVertices(shellOptsForEstimation, shapeId);
  const estimatedFaces = estimateFaces(estimatedVertices);
  const exceedsVertexLimit = estimatedVertices > HARD_LIMITS.MAX_VERTICES;

  if (exceedsVertexLimit) {
    params.vertexLimit = {
      state: "error",
      message: `Estimated ${estimatedVertices.toLocaleString()} vertices exceeds hard limit of ${HARD_LIMITS.MAX_VERTICES.toLocaleString()}`,
      safeValue: HARD_LIMITS.MAX_VERTICES,
    };
  } else if (estimatedVertices > HARD_LIMITS.MAX_VERTICES * 0.75) {
    params.vertexLimit = {
      state: "warning",
      message: `Estimated ${estimatedVertices.toLocaleString()} vertices approaching limit (${HARD_LIMITS.MAX_VERTICES.toLocaleString()})`,
    };
  } else {
    params.vertexLimit = { state: "normal", message: "" };
  }

  // Determine overall state
  const states = Object.values(params).map((p) => p.state);
  const overall: SafetyState = states.includes("error") ? "error" : states.includes("warning") ? "warning" : "normal";

  return {
    overall,
    params,
    estimatedVertices,
    estimatedFaces,
    exceedsVertexLimit,
  };
}

/**
 * Quick validation for UI feedback - only checks the specific parameter being changed.
 * Returns validation for a single parameter key.
 */
export function validateParamChange(
  design: Design,
  paramKey: keyof Design["shell"],
  newValue: number | boolean
): ParamValidation {
  // Map UI param keys to validation result keys
  const paramMap: Record<keyof Design["shell"], string> = {
    texture: "depth",
    depth: "depth",
    period: "period",
    twist: "twist",
    wall: "wallThickness",
    extra: "extraHeight",
    soft: "softEdge",
    band: "band",
    bandHeight: "bandHeight",
    skirt: "skirt",
    custom: "custom",
  };
  const mappedKey = paramMap[paramKey] ?? paramKey;
  const updatedShell = { ...design.shell, [paramKey]: newValue };
  const result = validateShellGeometry({ ...design, shell: updatedShell });
  return result.params[mappedKey] ?? { state: "normal", message: "" };
}

/**
 * Get the safe/clamped value for a parameter if it's in error state.
 * Use this to auto-correct when user hits "Fix it for me" or similar.
 */
export function getSafeValue(design: Design, paramKey: keyof Design["shell"]): number | boolean | undefined {
  const paramMap: Record<keyof Design["shell"], string> = {
    texture: "depth",
    depth: "depth",
    period: "period",
    twist: "twist",
    wall: "wallThickness",
    extra: "extraHeight",
    soft: "softEdge",
    band: "band",
    bandHeight: "bandHeight",
    skirt: "skirt",
    custom: "custom",
  };
  const mappedKey = paramMap[paramKey] ?? paramKey;
  const result = validateShellGeometry(design);
  return result.params[mappedKey]?.safeValue;
}

/**
 * Check if it's safe to proceed with a geometry build.
 * Returns true only if overall state is "normal" or "warning" (not "error").
 */
export function isSafeToBuild(design: Design): boolean {
  const result = validateShellGeometry(design);
  return result.overall !== "error";
}

/**
 * Get a human-readable summary of validation state for UI display.
 */
export function getValidationSummary(result: ValidationResult): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const [, param] of Object.entries(result.params)) {
    if (param.state === "error" && param.message) {
      errors.push(param.message);
    } else if (param.state === "warning" && param.message) {
      warnings.push(param.message);
    }
  }
  return { errors, warnings };
}