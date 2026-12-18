import { validateShellGeometry, estimateShellVertices, toEstimationOpts, HARD_LIMITS, SHAPE_COMPLEXITY, TEXTURE_LIMITS } from "./lib/validate.ts";

// Mock Design object factory
function createMockDesign(overrides = {}) {
  return {
    shape: {
      id: "circle",
      size: 40,
      border: 2,
      smooth: 1,
      artScale: 1,
      artX: 0,
      artY: 0,
      artRot: 0,
      lock: false,
      ...overrides.shape,
    },
    shell: {
      texture: "smooth",
      depth: 1,
      period: 4,
      twist: 0,
      wall: 2,
      extra: 5,
      soft: 1,
      band: false,
      bandHeight: 2,
      skirt: false,
      custom: { kind: "none", rows: 0 },
      ...overrides.shell,
    },
    colors: {
      shell: "#333333",
      lid: "#FFFFFF",
      cap: "#FF0000",
      band: "#FFD700",
      charm: "#888888",
      ...overrides.colors,
    },
    fit: {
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
      ...overrides.fit,
    },
    mech: {
      kind: "dome",
      auto: true,
      x: 0,
      y: 0,
      ...overrides.mech,
    },
    relief: {
      style: "flat",
      height: 0.6,
      bevel: 0.3,
      inset: 0.5,
      step: 0.2,
      lid: 0.8,
      ...overrides.relief,
    },
    under: {
      floor: 2,
      text: "",
      font: "Inter",
      size: 8,
      feet: false,
      depth: 0.3,
      ...overrides.under,
    },
    texts: [],
    charm: {
      on: false,
      ...overrides.charm,
    },
  };
}

console.log("=== Test: warns when wall thickness approaching max ===");
const design1 = createMockDesign({ shell: { wall: 9 } });
const result1 = validateShellGeometry(design1);
console.log("wallThickness state:", result1.params.wallThickness.state);
console.log("wallThickness message:", result1.params.wallThickness.message);
console.log("overall:", result1.overall);
console.log("estimatedVertices:", result1.estimatedVertices);
console.log("exceedsVertexLimit:", result1.exceedsVertexLimit);
console.log("vertexLimit state:", result1.params.vertexLimit?.state);
console.log("vertexLimit message:", result1.params.vertexLimit?.message);
console.log("");

console.log("=== Test: warns when shell diameter approaching max ===");
const design2 = createMockDesign({ shape: { size: 190 } });
const result2 = validateShellGeometry(design2);
console.log("diameter state:", result2.params.diameter.state);
console.log("diameter message:", result2.params.diameter.message);
console.log("overall:", result2.overall);
console.log("estimatedVertices:", result2.estimatedVertices);
console.log("exceedsVertexLimit:", result2.exceedsVertexLimit);
console.log("vertexLimit state:", result2.params.vertexLimit?.state);
console.log("vertexLimit message:", result2.params.vertexLimit?.message);
console.log("");

console.log("=== Test: warns when approaching vertex limit ===");
const design3 = createMockDesign({ shape: { size: 100 }, shell: { texture: "custom", depth: 2, period: 5 } });
const result3 = validateShellGeometry(design3);
console.log("overall:", result3.overall);
console.log("estimatedVertices:", result3.estimatedVertices);
console.log("exceedsVertexLimit:", result3.exceedsVertexLimit);
console.log("vertexLimit state:", result3.params.vertexLimit?.state);
console.log("vertexLimit message:", result3.params.vertexLimit?.message);
console.log("");

console.log("=== Test: isSafeToBuild returns true for warning design ===");
const design4 = createMockDesign({ shell: { wall: 9 } });
const result4 = validateShellGeometry(design4);
console.log("overall:", result4.overall);
console.log("isSafeToBuild:", result4.overall !== "error");
console.log("estimatedVertices:", result4.estimatedVertices);
console.log("exceedsVertexLimit:", result4.exceedsVertexLimit);
console.log("");

console.log("=== Test: handles zero values correctly (smooth texture) ===");
const design5 = createMockDesign({ shell: { texture: "smooth", depth: 0, period: 0, extra: 0, soft: 0 } });
const result5 = validateShellGeometry(design5);
console.log("overall:", result5.overall);
console.log("estimatedVertices:", result5.estimatedVertices);
console.log("exceedsVertexLimit:", result5.exceedsVertexLimit);
console.log("vertexLimit state:", result5.params.vertexLimit?.state);
console.log("vertexLimit message:", result5.params.vertexLimit?.message);
console.log("depth state:", result5.params.depth?.state);
console.log("period state:", result5.params.period?.state);
console.log("");

console.log("=== HARD_LIMITS ===");
console.log("MAX_VERTICES:", HARD_LIMITS.MAX_VERTICES);
console.log("MAX_VERTICES * 0.75:", HARD_LIMITS.MAX_VERTICES * 0.75);