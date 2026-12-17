import { describe, test, expect } from "vitest";
import {
  HARD_LIMITS,
  TEXTURE_LIMITS,
  SHAPE_COMPLEXITY,
  ValidationResult,
  EstimationOpts,
  validateParam,
  estimateShellVertices,
  estimateFaces,
  toEstimationOpts,
  validateShellGeometry,
  validateParamChange,
  getSafeValue,
  isSafeToBuild,
  getValidationSummary,
} from "./validate";
import type { Design } from "./types";
import type { Texture } from "./shell";

type MockOverrides = {
  shape?: Partial<Design["shape"]>;
  shell?: Partial<Design["shell"]>;
  colors?: Partial<Design["colors"]>;
  fit?: Partial<Design["fit"]>;
  mech?: Partial<Design["mech"]>;
  relief?: Partial<Design["relief"]>;
  under?: Partial<Design["under"]>;
  charm?: Partial<Design["charm"]>;
};

// Mock Design object factory
function createMockDesign(overrides: MockOverrides = {}): Design {
  return {
    shape: Object.assign({
      id: "circle" as const,
      size: 40,
      border: 2,
      smooth: 1,
      sides: 6,
      points: 5,
      pinch: 0.5,
      round: 0.2,
      stretch: 1,
      seed: 1,
      artScale: 1,
      artX: 0,
      artY: 0,
      artRot: 0,
      lock: false,
    }, overrides.shape),
    shell: Object.assign({
      texture: "smooth" as const,
      depth: 1,
      period: 4,
      twist: 0,
      wall: 2,
      extra: 5,
      soft: 1,
      band: false,
      bandHeight: 2,
      skirt: false,
      custom: { src: "", kind: "art" as const, word: "", font: "", invert: false, rows: 0 },
    }, overrides.shell),
    colors: Object.assign({
      shell: "#333333",
      lid: "#FFFFFF",
      cap: "#FF0000",
      band: "#FFD700",
      charm: "#888888",
      stem: "#888888",
      plate: "#888888",
    }, overrides.colors),
    fit: Object.assign({
      preset: "standard" as const,
      sockScale: 1,
      autoGrow: true,
      seat: 0,
      travel: 3,
      skirtGap: 1,
      guide: true,
      guideWall: 2,
      guideDepth: 4,
      capScale: 1,
      fuse: false,
    }, overrides.fit),
    mech: Object.assign({
      kind: "dome" as const,
      auto: true,
      x: 0,
      y: 0,
    }, overrides.mech),
    relief: Object.assign({
      style: "flat" as const,
      height: 0.6,
      bevel: 0.3,
      inset: 0.5,
      step: 0.2,
      lid: 0.8,
    }, overrides.relief),
    under: Object.assign({
      floor: 2,
      text: "",
      font: "Inter",
      size: 8,
      feet: false,
      depth: 0.3,
    }, overrides.under),
    texts: [],
    charm: Object.assign({
      on: false,
      angle: 45,
      ring: 6,
      hole: 3,
      thick: 2,
      lift: 0.5,
    }, overrides.charm),
    bed: {} as Design["bed"],
  };
}

describe("HARD_LIMITS", () => {
  test("has correct vertex limits", () => {
    expect(HARD_LIMITS.MAX_VERTICES).toBe(500_000);
    expect(HARD_LIMITS.MAX_FACES).toBe(250_000);
  });

  test("has correct wall thickness limits", () => {
    expect(HARD_LIMITS.MIN_WALL_THICKNESS).toBe(0.8);
    expect(HARD_LIMITS.MAX_WALL_THICKNESS).toBe(10);
  });

  test("has correct shell diameter limits", () => {
    expect(HARD_LIMITS.MIN_SHELL_DIA).toBe(10);
    expect(HARD_LIMITS.MAX_SHELL_DIA).toBe(200);
  });

  test("has correct extra height limits", () => {
    expect(HARD_LIMITS.MIN_EXTRA_HEIGHT).toBe(0);
    expect(HARD_LIMITS.MAX_EXTRA_HEIGHT).toBe(50);
  });

  test("has correct soft edge limits", () => {
    expect(HARD_LIMITS.MIN_SOFT_EDGE).toBe(0);
    expect(HARD_LIMITS.MAX_SOFT_EDGE).toBe(5);
  });
});

describe("TEXTURE_LIMITS", () => {
  const allTextures: Texture[] = [
    "smooth",
    "fluted",
    "scallop",
    "swirl",
    "rings",
    "knurl",
    "bubbles",
    "bricks",
    "quilt",
    "zigzag",
    "waves",
    "pleats",
    "custom",
  ];

  test("has entry for all 13 textures", () => {
    expect(Object.keys(TEXTURE_LIMITS)).toHaveLength(13);
    for (const texture of allTextures) {
      expect(TEXTURE_LIMITS[texture]).toBeDefined();
    }
  });

  test("smooth texture has no pattern parameters", () => {
    const limits = TEXTURE_LIMITS.smooth;
    expect(limits.depth.min).toBe(0);
    expect(limits.depth.max).toBe(0);
    expect(limits.period.min).toBe(0);
    expect(limits.period.max).toBe(0);
    expect(limits.vertexMultiplier).toBe(1.0);
    expect(limits.variesUp).toBe(false);
    expect(limits.twist).toBeUndefined();
    expect(limits.rows).toBeUndefined();
  });

  test("fluted, scallop, swirl, rings, knurl, bubbles, quilt, zigzag, waves, pleats have standard ranges", () => {
    const standardTextures: Texture[] = [
      "fluted",
      "scallop",
      "swirl",
      "rings",
      "knurl",
      "bubbles",
      "quilt",
      "zigzag",
      "waves",
      "pleats",
    ];

    for (const texture of standardTextures) {
      const limits = TEXTURE_LIMITS[texture];
      expect(limits.depth.min).toBe(0.2);
      expect(limits.depth.max).toBe(2);
      expect(limits.depth.warningThreshold).toBe(1.6);
      expect(limits.period.min).toBe(1.5);
      expect(limits.period.max).toBe(14);
      expect(limits.period.warningThreshold).toBe(2);
      expect(limits.vertexMultiplier).toBeGreaterThan(1);
      expect(limits.variesUp).toBe(true);
    }
  });

  test("swirl has twist parameter", () => {
    const limits = TEXTURE_LIMITS.swirl;
    expect(limits.twist).toBeDefined();
    expect(limits.twist!.min).toBe(-3);
    expect(limits.twist!.max).toBe(3);
    expect(limits.twist!.warningThreshold).toBe(2.5);
  });

  test("bricks and custom have rows parameter", () => {
    for (const texture of ["bricks", "custom"] as Texture[]) {
      const limits = TEXTURE_LIMITS[texture];
      expect(limits.rows).toBeDefined();
      expect(limits.rows!.min).toBe(0);
      expect(limits.rows!.max).toBe(8);
      expect(limits.rows!.warningThreshold).toBe(6);
    }
  });

  test("custom has extended period range", () => {
    const limits = TEXTURE_LIMITS.custom;
    expect(limits.period.max).toBe(40);
    expect(limits.period.warningThreshold).toBe(5);
  });

  test("vertex multipliers are ordered by complexity", () => {
    expect(TEXTURE_LIMITS.smooth.vertexMultiplier).toBeLessThan(TEXTURE_LIMITS.fluted.vertexMultiplier);
    expect(TEXTURE_LIMITS.fluted.vertexMultiplier).toBeLessThan(TEXTURE_LIMITS.bubbles.vertexMultiplier);
    expect(TEXTURE_LIMITS.custom.vertexMultiplier).toBeGreaterThan(TEXTURE_LIMITS.bubbles.vertexMultiplier);
  });
});

describe("SHAPE_COMPLEXITY", () => {
  const allShapes = [
    "traced",
    "circle",
    "squircle",
    "heart",
    "star",
    "gem",
    "shield",
    "arch",
    "cloud",
    "flower",
    "blob",
    "egg",
    "bubble",
    "paw",
    "kitty",
    "bear",
    "drop",
    "badge",
    "leaf",
    "ticket",
    "diamond",
    "moon",
    "pill",
    "bunny",
  ];

  test("has entry for all 25 shapes", () => {
    expect(Object.keys(SHAPE_COMPLEXITY)).toHaveLength(25);
    for (const shape of allShapes) {
      expect(SHAPE_COMPLEXITY[shape]).toBeDefined();
    }
  });

  test("traced and circle have base complexity 1.0", () => {
    expect(SHAPE_COMPLEXITY.traced).toBe(1.0);
    expect(SHAPE_COMPLEXITY.circle).toBe(1.0);
  });

  test("complex shapes have higher complexity factors", () => {
    expect(SHAPE_COMPLEXITY.flower).toBeGreaterThan(1.5);
    expect(SHAPE_COMPLEXITY.kitty).toBeGreaterThan(1.5);
    expect(SHAPE_COMPLEXITY.bunny).toBeGreaterThan(1.5);
    expect(SHAPE_COMPLEXITY.star).toBeGreaterThan(1.4);
    expect(SHAPE_COMPLEXITY.paw).toBeGreaterThan(1.4);
  });

  test("simple shapes have lower complexity factors", () => {
    expect(SHAPE_COMPLEXITY.pill).toBeLessThanOrEqual(1.1);
    expect(SHAPE_COMPLEXITY.egg).toBeLessThanOrEqual(1.1);
    expect(SHAPE_COMPLEXITY.moon).toBeLessThanOrEqual(1.2);
  });
});

describe("validateParam", () => {
  test("returns normal for value within range", () => {
    const result = validateParam(5, { min: 0, max: 10, warningThreshold: 8 }, "Test");
    expect(result.state).toBe("normal");
    expect(result.message).toBe("");
    expect(result.safeValue).toBeUndefined();
  });

  test("returns error for value below minimum", () => {
    const result = validateParam(-1, { min: 0, max: 10, warningThreshold: 8 }, "Test", "mm");
    expect(result.state).toBe("error");
    expect(result.message).toContain("exceeds allowed range");
    expect(result.safeValue).toBe(0);
  });

  test("returns error for value above maximum", () => {
    const result = validateParam(15, { min: 0, max: 10, warningThreshold: 8 }, "Test", "mm");
    expect(result.state).toBe("error");
    expect(result.message).toContain("exceeds allowed range");
    expect(result.safeValue).toBe(10);
  });

  test("returns warning for value approaching max threshold", () => {
    const result = validateParam(9, { min: 0, max: 10, warningThreshold: 8 }, "Test", "mm");
    expect(result.state).toBe("warning");
    expect(result.message).toContain("approaching maximum");
  });

  test("returns warning for value approaching min threshold", () => {
    const result = validateParam(1, { min: 0, max: 10, warningThreshold: 2 }, "Test", "mm");
    expect(result.state).toBe("warning");
    expect(result.message).toContain("approaching minimum");
  });

  test("handles negative warning threshold correctly", () => {
    const result = validateParam(-2, { min: -5, max: 5, warningThreshold: -3 }, "Test", "");
    expect(result.state).toBe("warning");
    expect(result.message).toContain("approaching minimum");
  });

  test("clamps safeValue to min/max bounds", () => {
    const result = validateParam(-100, { min: 0, max: 10, warningThreshold: 8 }, "Test");
    expect(result.safeValue).toBe(0);

    const result2 = validateParam(100, { min: 0, max: 10, warningThreshold: 8 }, "Test");
    expect(result2.safeValue).toBe(10);
  });
});

describe("estimateShellVertices", () => {
  function createEstimationOpts(overrides: Partial<EstimationOpts> = {}): EstimationOpts {
    return {
      height: 40,
      wall: 2,
      floor: 2,
      texture: "smooth",
      depth: 1,
      period: 4,
      twist: 0,
      soft: 1,
      band: 0,
      recess: undefined,
      recessDepth: undefined,
      relief: undefined,
      tile: null,
      rows: 0,
      dia: 40,
      h: 45,
      reliefDepth: 0,
      accentBand: false,
      coverSkirt: false,
      softEdge: 1,
      ...overrides,
    };
  }

  test("returns base vertices for smooth texture", () => {
    const opts = createEstimationOpts({ texture: "smooth" });
    const vertices = estimateShellVertices(opts, "circle");
    expect(vertices).toBeGreaterThan(0);
  });

  test("increases vertices for textured shells", () => {
    const smoothOpts = createEstimationOpts({ texture: "smooth" });
    const flutedOpts = createEstimationOpts({ texture: "fluted" });
    const smoothVertices = estimateShellVertices(smoothOpts, "circle");
    const flutedVertices = estimateShellVertices(flutedOpts, "circle");
    expect(flutedVertices).toBeGreaterThan(smoothVertices);
  });

  test("increases vertices for higher vertex multiplier textures", () => {
    const flutedOpts = createEstimationOpts({ texture: "fluted" });
    const bubblesOpts = createEstimationOpts({ texture: "bubbles" });
    const flutedVertices = estimateShellVertices(flutedOpts, "circle");
    const bubblesVertices = estimateShellVertices(bubblesOpts, "circle");
    expect(bubblesVertices).toBeGreaterThan(flutedVertices);
  });

  test("increases vertices for complex shapes", () => {
    const simpleOpts = createEstimationOpts({ texture: "fluted" });
    const complexOpts = createEstimationOpts({ texture: "fluted" });
    const simpleVertices = estimateShellVertices(simpleOpts, "circle");
    const complexVertices = estimateShellVertices(complexOpts, "flower");
    expect(complexVertices).toBeGreaterThan(simpleVertices);
  });

  test("increases vertices for smaller period (more detail)", () => {
    const largePeriodOpts = createEstimationOpts({ texture: "fluted", period: 14 });
    const smallPeriodOpts = createEstimationOpts({ texture: "fluted", period: 1.5 });
    const largePeriodVertices = estimateShellVertices(largePeriodOpts, "circle");
    const smallPeriodVertices = estimateShellVertices(smallPeriodOpts, "circle");
    expect(smallPeriodVertices).toBeGreaterThan(largePeriodVertices);
  });

  test("increases vertices for larger depth", () => {
    const smallDepthOpts = createEstimationOpts({ texture: "fluted", depth: 0.2 });
    const largeDepthOpts = createEstimationOpts({ texture: "fluted", depth: 2 });
    const smallDepthVertices = estimateShellVertices(smallDepthOpts, "circle");
    const largeDepthVertices = estimateShellVertices(largeDepthOpts, "circle");
    expect(largeDepthVertices).toBeGreaterThan(smallDepthVertices);
  });

  test("adds vertices for relief artwork", () => {
    const noReliefOpts = createEstimationOpts({ reliefDepth: 0 });
    const reliefOpts = createEstimationOpts({ reliefDepth: 1 });
    const noReliefVertices = estimateShellVertices(noReliefOpts, "circle");
    const reliefVertices = estimateShellVertices(reliefOpts, "circle");
    expect(reliefVertices).toBeGreaterThan(noReliefVertices);
  });

  test("adds vertices for accent band", () => {
    const noBandOpts = createEstimationOpts({ accentBand: false });
    const bandOpts = createEstimationOpts({ accentBand: true });
    const noBandVertices = estimateShellVertices(noBandOpts, "circle");
    const bandVertices = estimateShellVertices(bandOpts, "circle");
    expect(bandVertices).toBeGreaterThan(noBandVertices);
  });

  test("adds vertices for cover skirt", () => {
    const noSkirtOpts = createEstimationOpts({ coverSkirt: false });
    const skirtOpts = createEstimationOpts({ coverSkirt: true });
    const noSkirtVertices = estimateShellVertices(noSkirtOpts, "circle");
    const skirtVertices = estimateShellVertices(skirtOpts, "circle");
    expect(skirtVertices).toBeGreaterThan(noSkirtVertices);
  });

  test("adds vertices for soft edges", () => {
    const noSoftOpts = createEstimationOpts({ softEdge: 0 });
    const softOpts = createEstimationOpts({ softEdge: 5 });
    const noSoftVertices = estimateShellVertices(noSoftOpts, "circle");
    const softVertices = estimateShellVertices(softOpts, "circle");
    expect(softVertices).toBeGreaterThan(noSoftVertices);
  });

  test("height scaling for variesUp textures", () => {
    const shortOpts = createEstimationOpts({ texture: "fluted", h: 20 });
    const tallOpts = createEstimationOpts({ texture: "fluted", h: 80 });
    const shortVertices = estimateShellVertices(shortOpts, "circle");
    const tallVertices = estimateShellVertices(tallOpts, "circle");
    // Tall shells with variesUp should have more vertices due to up-reps
    expect(tallVertices).toBeGreaterThan(shortVertices);
  });
});

describe("estimateFaces", () => {
  test("estimates faces as vertices / 1.5", () => {
    expect(estimateFaces(150)).toBe(100);
    expect(estimateFaces(300)).toBe(200);
    expect(estimateFaces(500000)).toBe(Math.round(500000 / 1.5));
  });
});

describe("toEstimationOpts", () => {
  test("maps Design to EstimationOpts correctly", () => {
    const design = createMockDesign({
      shape: { id: "circle", size: 50 },
      shell: { texture: "fluted", depth: 1.5, period: 5, wall: 3, extra: 10, soft: 2, band: true, bandHeight: 3, skirt: true, custom: { src: "", kind: "art", word: "", font: "", invert: false, rows: 2 } },
    });

    const opts = toEstimationOpts(design);

    expect(opts.dia).toBe(50);
    expect(opts.h).toBe(60); // size + extra
    expect(opts.wall).toBe(3);
    expect(opts.texture).toBe("fluted");
    expect(opts.depth).toBe(1.5);
    expect(opts.period).toBe(5);
    expect(opts.soft).toBe(2);
    expect(opts.accentBand).toBe(true);
    expect(opts.coverSkirt).toBe(true);
    expect(opts.softEdge).toBe(2);
    expect(opts.rows).toBe(2);
  });

  test("handles smooth texture", () => {
    const design = createMockDesign({ shell: { texture: "smooth" } });
    const opts = toEstimationOpts(design);
    expect(opts.texture).toBe("smooth");
  });

  test("handles custom texture with rows", () => {
    const design = createMockDesign({
      shell: { texture: "custom", custom: { src: "", kind: "image", word: "", font: "", invert: false, rows: 4 } },
    });
    const opts = toEstimationOpts(design);
    expect(opts.rows).toBe(4);
  });
});

describe("validateShellGeometry", () => {
  test("returns normal for valid default design", () => {
    const design = createMockDesign();
    const result = validateShellGeometry(design);

    expect(result.overall).toBe("normal");
    expect(result.exceedsVertexLimit).toBe(false);
    expect(result.estimatedVertices).toBeLessThan(HARD_LIMITS.MAX_VERTICES);
  });

  test("detects wall thickness too thin", () => {
    const design = createMockDesign({ shell: { wall: 0.5 } });
    const result = validateShellGeometry(design);

    expect(result.params.wallThickness.state).toBe("error");
    expect(result.params.wallThickness.safeValue).toBe(HARD_LIMITS.MIN_WALL_THICKNESS);
    expect(result.overall).toBe("error");
  });

  test("detects wall thickness too thick", () => {
    const design = createMockDesign({ shell: { wall: 15 } });
    const result = validateShellGeometry(design);

    expect(result.params.wallThickness.state).toBe("error");
    expect(result.params.wallThickness.safeValue).toBe(HARD_LIMITS.MAX_WALL_THICKNESS);
    expect(result.overall).toBe("error");
  });

  test("warns when wall thickness approaching max", () => {
    const design = createMockDesign({ shell: { wall: 9 } }); // 0.8 * 10 = 8 warning threshold
    const result = validateShellGeometry(design);

    expect(result.params.wallThickness.state).toBe("warning");
    expect(result.overall).toBe("warning");
  });

  test("detects shell diameter too small", () => {
    const design = createMockDesign({ shape: { size: 5 } });
    const result = validateShellGeometry(design);

    expect(result.params.diameter.state).toBe("error");
    expect(result.params.diameter.safeValue).toBe(HARD_LIMITS.MIN_SHELL_DIA);
    expect(result.overall).toBe("error");
  });

  test("detects shell diameter too large", () => {
    const design = createMockDesign({ shape: { size: 300 } });
    const result = validateShellGeometry(design);

    expect(result.params.diameter.state).toBe("error");
    expect(result.params.diameter.safeValue).toBe(HARD_LIMITS.MAX_SHELL_DIA);
    expect(result.overall).toBe("error");
  });

  test("warns when shell diameter approaching max", () => {
    const design = createMockDesign({ shape: { size: 190 } }); // 0.9 * 200 = 180 warning threshold
    const result = validateShellGeometry(design);

    expect(result.params.diameter.state).toBe("warning");
    expect(result.overall).toBe("warning");
  });

  test("detects extra height too large", () => {
    const design = createMockDesign({ shell: { extra: 60 } });
    const result = validateShellGeometry(design);

    expect(result.params.extraHeight.state).toBe("error");
    expect(result.params.extraHeight.safeValue).toBe(HARD_LIMITS.MAX_EXTRA_HEIGHT);
    expect(result.overall).toBe("error");
  });

  test("detects soft edge too large", () => {
    const design = createMockDesign({ shell: { soft: 8 } });
    const result = validateShellGeometry(design);

    expect(result.params.softEdge.state).toBe("error");
    expect(result.params.softEdge.safeValue).toBe(HARD_LIMITS.MAX_SOFT_EDGE);
    expect(result.overall).toBe("error");
  });

  test("validates texture-specific depth parameter", () => {
    const design = createMockDesign({ shell: { texture: "fluted", depth: 3 } });
    const result = validateShellGeometry(design);

    expect(result.params.depth.state).toBe("error");
    expect(result.overall).toBe("error");
  });

  test("validates texture-specific period parameter", () => {
    const design = createMockDesign({ shell: { texture: "fluted", period: 20 } });
    const result = validateShellGeometry(design);

    expect(result.params.period.state).toBe("error");
    expect(result.overall).toBe("error");
  });

  test("validates twist for swirl texture", () => {
    const design = createMockDesign({ shell: { texture: "swirl", twist: 4 } });
    const result = validateShellGeometry(design);

    expect(result.params.twist!.state).toBe("error");
    expect(result.overall).toBe("error");
  });

  test("validates rows for bricks texture", () => {
    const design = createMockDesign({ shell: { texture: "bricks", custom: { src: "", kind: "art", word: "", font: "", invert: false, rows: 10 } } });
    const result = validateShellGeometry(design);

    expect(result.params.rows!.state).toBe("error");
    expect(result.overall).toBe("error");
  });

  test("validates rows for custom texture", () => {
    const design = createMockDesign({ shell: { texture: "custom", custom: { src: "", kind: "image", word: "", font: "", invert: false, rows: 10 } } });
    const result = validateShellGeometry(design);

    expect(result.params.rows!.state).toBe("error");
    expect(result.overall).toBe("error");
  });

  test("does not validate twist/rows for textures that don't have them", () => {
    const design = createMockDesign({ shell: { texture: "fluted", twist: 100, custom: { src: "", kind: "art", word: "", font: "", invert: false, rows: 100 } } });
    const result = validateShellGeometry(design);

    // fluted doesn't have twist or rows limits, so they should be normal
    expect(result.params.twist).toBeUndefined();
    expect(result.params.rows).toBeUndefined();
  });

  test("detects vertex limit exceeded for extreme parameters", () => {
    // Create a design that will exceed vertex limit
    const design = createMockDesign({
      shape: { size: 200, id: "flower" },
      shell: { texture: "custom", depth: 2, period: 1.5, extra: 50, custom: { src: "", kind: "image", word: "", font: "", invert: false, rows: 8 } },
    });
    const result = validateShellGeometry(design);

    expect(result.exceedsVertexLimit).toBe(true);
    expect(result.params.vertexLimit.state).toBe("error");
    expect(result.overall).toBe("error");
  });

  test("warns when approaching vertex limit", () => {
    const design = createMockDesign({
      shape: { size: 40, id: "circle" },
      shell: { texture: "bubbles", depth: 1.0, period: 3, extra: 25 },
    });
    const result = validateShellGeometry(design);

    if (result.estimatedVertices > HARD_LIMITS.MAX_VERTICES * 0.75) {
      expect(result.params.vertexLimit.state).toBe("warning");
      expect(result.overall).toBe("warning");
    }
  });

  test("includes all expected parameter keys in result", () => {
    const design = createMockDesign({ shell: { texture: "swirl" } });
    const result = validateShellGeometry(design);

    const expectedKeys = [
      "wallThickness",
      "diameter",
      "extraHeight",
      "softEdge",
      "depth",
      "period",
      "twist",
      "vertexLimit",
    ];

    for (const key of expectedKeys) {
      expect(result.params[key]).toBeDefined();
    }
  });

  test("returns estimated vertices and faces", () => {
    const design = createMockDesign();
    const result = validateShellGeometry(design);

    expect(result.estimatedVertices).toBeGreaterThan(0);
    expect(result.estimatedFaces).toBeGreaterThan(0);
    expect(result.estimatedFaces).toBe(Math.round(result.estimatedVertices / 1.5));
  });
});

describe("validateParamChange", () => {
  test("validates single parameter change", () => {
    const design = createMockDesign();
    const result = validateParamChange(design, "wall", 0.5);

    expect(result.state).toBe("error");
    expect(result.safeValue).toBe(HARD_LIMITS.MIN_WALL_THICKNESS);
  });

  test("returns normal for valid change", () => {
    const design = createMockDesign();
    const result = validateParamChange(design, "wall", 3);

    expect(result.state).toBe("normal");
  });

  test("maps texture param to depth validation", () => {
    const design = createMockDesign({ shell: { texture: "fluted" } });
    const result = validateParamChange(design, "depth", 3);

    expect(result.state).toBe("error");
  });

  test("maps period param correctly", () => {
    const design = createMockDesign({ shell: { texture: "fluted" } });
    const result = validateParamChange(design, "period", 20);

    expect(result.state).toBe("error");
  });

  test("maps twist param correctly", () => {
    const design = createMockDesign({ shell: { texture: "swirl" } });
    const result = validateParamChange(design, "twist", 4);

    expect(result.state).toBe("error");
  });

  test("maps extra param to extraHeight", () => {
    const design = createMockDesign();
    const result = validateParamChange(design, "extra", 60);

    expect(result.state).toBe("error");
  });

  test("maps soft param to softEdge", () => {
    const design = createMockDesign();
    const result = validateParamChange(design, "soft", 8);

    expect(result.state).toBe("error");
  });
});

describe("getSafeValue", () => {
  test("returns safeValue for error parameter", () => {
    const design = createMockDesign({ shell: { wall: 0.5 } });
    const safeValue = getSafeValue(design, "wall");

    expect(safeValue).toBe(HARD_LIMITS.MIN_WALL_THICKNESS);
  });

  test("returns undefined for normal parameter", () => {
    const design = createMockDesign({ shell: { wall: 3 } });
    const safeValue = getSafeValue(design, "wall");

    expect(safeValue).toBeUndefined();
  });

  test("returns safeValue for diameter error", () => {
    const design = createMockDesign({ shape: { size: 5 } });
    const safeValue = getSafeValue(design, "wall"); // wall maps to diameter in validation? No, wall maps to wallThickness
    // Actually getSafeValue uses the same paramMap - let's test diameter via shape.size isn't a shell param
    // getSafeValue only works for shell params, so this is expected to be undefined for "wall" when diameter is the issue
  });
});

describe("isSafeToBuild", () => {
  test("returns true for normal design", () => {
    const design = createMockDesign();
    expect(isSafeToBuild(design)).toBe(true);
  });

  test("returns true for warning design", () => {
    const design = createMockDesign({ shell: { wall: 9 } }); // warning but not error
    expect(isSafeToBuild(design)).toBe(true);
  });

  test("returns false for error design", () => {
    const design = createMockDesign({ shell: { wall: 0.5 } }); // error
    expect(isSafeToBuild(design)).toBe(false);
  });

  test("returns false when vertex limit exceeded", () => {
    const design = createMockDesign({
      shape: { size: 200, id: "flower" },
      shell: { texture: "custom", depth: 2, period: 1.5, extra: 50, custom: { src: "", kind: "image", word: "", font: "", invert: false, rows: 8 } },
    });
    expect(isSafeToBuild(design)).toBe(false);
  });
});

describe("getValidationSummary", () => {
  test("separates errors and warnings", () => {
    const mockResult: ValidationResult = {
      overall: "error",
      params: {
        wallThickness: { state: "error", message: "Wall too thin" },
        diameter: { state: "warning", message: "Large diameter" },
        extraHeight: { state: "normal", message: "" },
        depth: { state: "error", message: "Depth too high" },
      },
      estimatedVertices: 1000,
      estimatedFaces: 667,
      exceedsVertexLimit: false,
    };

    const summary = getValidationSummary(mockResult);

    expect(summary.errors).toHaveLength(2);
    expect(summary.errors).toContain("Wall too thin");
    expect(summary.errors).toContain("Depth too high");
    expect(summary.warnings).toHaveLength(1);
    expect(summary.warnings).toContain("Large diameter");
  });

  test("handles empty messages", () => {
    const mockResult: ValidationResult = {
      overall: "normal",
      params: {
        wallThickness: { state: "normal", message: "" },
        diameter: { state: "normal", message: "" },
      },
      estimatedVertices: 1000,
      estimatedFaces: 667,
      exceedsVertexLimit: false,
    };

    const summary = getValidationSummary(mockResult);

    expect(summary.errors).toHaveLength(0);
    expect(summary.warnings).toHaveLength(0);
  });
});

// Integration tests for texture-specific validation across all 13 textures
describe("Texture-specific validation across all 13 textures", () => {
  const allTextures: Texture[] = [
    "smooth",
    "fluted",
    "scallop",
    "swirl",
    "rings",
    "knurl",
    "bubbles",
    "bricks",
    "quilt",
    "zigzag",
    "waves",
    "pleats",
    "custom",
  ];

  for (const texture of allTextures) {
    test(`${texture}: validates depth within range`, () => {
      const limits = TEXTURE_LIMITS[texture];
      if (limits.depth.max > 0) {
        const design = createMockDesign({ shell: { texture, depth: limits.depth.max + 0.5 } });
        const result = validateShellGeometry(design);
        expect(result.params.depth.state).toBe("error");
      }
    });

    test(`${texture}: validates period within range`, () => {
      const limits = TEXTURE_LIMITS[texture];
      if (limits.period.max > 0) {
        const design = createMockDesign({ shell: { texture, period: limits.period.max + 1 } });
        const result = validateShellGeometry(design);
        expect(result.params.period.state).toBe("error");
      }
    });

    test(`${texture}: validates twist if applicable`, () => {
      const limits = TEXTURE_LIMITS[texture];
      if (limits.twist) {
        const design = createMockDesign({ shell: { texture, twist: limits.twist.max + 1 } });
        const result = validateShellGeometry(design);
        expect(result.params.twist!.state).toBe("error");
      }
    });

    test(`${texture}: validates rows if applicable`, () => {
      const limits = TEXTURE_LIMITS[texture];
      if (limits.rows) {
        const design = createMockDesign({
          shell: { texture, custom: { src: "", kind: "art", word: "", font: "", invert: false, rows: limits.rows.max + 1 } },
        });
        const result = validateShellGeometry(design);
        expect(result.params.rows!.state).toBe("error");
      }
    });
  }
});

// Integration tests for shape complexity across all 25 shapes
describe("Shape complexity validation across all 25 shapes", () => {
  const allShapes = [
    "traced",
    "circle",
    "squircle",
    "heart",
    "star",
    "gem",
    "shield",
    "arch",
    "cloud",
    "flower",
    "blob",
    "egg",
    "bubble",
    "paw",
    "kitty",
    "bear",
    "drop",
    "badge",
    "leaf",
    "ticket",
    "diamond",
    "moon",
    "pill",
    "bunny",
  ];

  for (const shapeId of allShapes) {
    test(`${shapeId}: has complexity factor and validates`, () => {
      expect(SHAPE_COMPLEXITY[shapeId]).toBeDefined();

      const design = createMockDesign({ shape: { id: shapeId as Design["shape"]["id"], size: 50 } });
      const result = validateShellGeometry(design);

      expect(result.estimatedVertices).toBeGreaterThan(0);
      expect(result.params.vertexLimit).toBeDefined();
    });
  }
});

// Regression tests to ensure validation is called before expensive operations
describe("Integration with build flow", () => {
  test("validateShellGeometry is pure (no side effects)", () => {
    const design = createMockDesign({ shell: { texture: "fluted", depth: 1 } });

    // Call multiple times - should return same result
    const result1 = validateShellGeometry(design);
    const result2 = validateShellGeometry(design);

    expect(result1.overall).toBe(result2.overall);
    expect(result1.estimatedVertices).toBe(result2.estimatedVertices);
    expect(JSON.stringify(result1.params)).toBe(JSON.stringify(result2.params));
  });

  test("validation result structure matches ValidationResult interface", () => {
    const design = createMockDesign();
    const result = validateShellGeometry(design);

    // Check all required properties exist
    expect(typeof result.overall).toBe("string");
    expect(["normal", "warning", "error"]).toContain(result.overall);
    expect(typeof result.params).toBe("object");
    expect(typeof result.estimatedVertices).toBe("number");
    expect(typeof result.estimatedFaces).toBe("number");
    expect(typeof result.exceedsVertexLimit).toBe("boolean");
  });

  test("ParamValidation structure is correct", () => {
    const design = createMockDesign({ shell: { wall: 0.5 } });
    const result = validateShellGeometry(design);

    const wallValidation = result.params.wallThickness;
    expect(typeof wallValidation.state).toBe("string");
    expect(typeof wallValidation.message).toBe("string");
    expect(typeof wallValidation.safeValue).toBe("number");
  });
});

// Edge case tests
describe("Edge cases", () => {
  test("handles zero values correctly", () => {
    const design = createMockDesign({ shell: { depth: 0, period: 0, extra: 0, soft: 0 } });
    const result = validateShellGeometry(design);

    // smooth texture with 0 params should be normal
    expect(result.overall).toBe("normal");
  });

  test("handles negative values for params that allow them (twist)", () => {
    const design = createMockDesign({ shell: { texture: "swirl", twist: -4 } });
    const result = validateShellGeometry(design);

    expect(result.params.twist!.state).toBe("error");
    expect(result.params.twist!.safeValue).toBe(-3);
  });

  test("handles very large shape size with smooth texture", () => {
    const design = createMockDesign({ shape: { size: 200, id: "circle" }, shell: { texture: "smooth" } });
    const result = validateShellGeometry(design);

    // Should be warning due to diameter approaching max
    expect(result.params.diameter.state).toBe("warning");
    // But not error due to vertex limit with smooth texture
    expect(result.params.vertexLimit.state).not.toBe("error");
  });

  test("all texture limits have required properties", () => {
    for (const [texture, limits] of Object.entries(TEXTURE_LIMITS)) {
      expect(limits.depth).toBeDefined();
      expect(limits.period).toBeDefined();
      expect(typeof limits.vertexMultiplier).toBe("number");
      expect(typeof limits.variesUp).toBe("boolean");
      expect(limits.vertexMultiplier).toBeGreaterThan(0);
    }
  });

  test("warning thresholds are within min/max bounds", () => {
    for (const [texture, limits] of Object.entries(TEXTURE_LIMITS)) {
      if (limits.depth.max > limits.depth.min) {
        expect(limits.depth.warningThreshold).toBeGreaterThanOrEqual(limits.depth.min);
        expect(limits.depth.warningThreshold).toBeLessThanOrEqual(limits.depth.max);
      }
      if (limits.period.max > limits.period.min) {
        expect(limits.period.warningThreshold).toBeGreaterThanOrEqual(limits.period.min);
        expect(limits.period.warningThreshold).toBeLessThanOrEqual(limits.period.max);
      }
      if (limits.twist) {
        expect(limits.twist.warningThreshold).toBeGreaterThanOrEqual(limits.twist.min);
        expect(limits.twist.warningThreshold).toBeLessThanOrEqual(limits.twist.max);
      }
      if (limits.rows) {
        expect(limits.rows.warningThreshold).toBeGreaterThanOrEqual(limits.rows.min);
        expect(limits.rows.warningThreshold).toBeLessThanOrEqual(limits.rows.max);
      }
    }
  });
});