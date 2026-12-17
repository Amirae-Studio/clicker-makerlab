// Debug test - simpler version
import { validateShellGeometry, validateParam, HARD_LIMITS, TEXTURE_LIMITS, toEstimationOpts, estimateShellVertices } from './lib/validate.ts';

function createMockDesign(overrides = {}) {
  const base = {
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
    },
    colors: {
      shell: "#333333",
      lid: "#FFFFFF",
      cap: "#FF0000",
      band: "#FFD700",
      charm: "#888888",
    },
    fit: {},
    mech: {},
    relief: {},
    under: {},
    texts: [],
    charm: {},
  };

  // Deep merge for shape and shell
  return {
    ...base,
    shape: { ...base.shape, ...overrides.shape },
    shell: { ...base.shell, ...overrides.shell },
  };
}

const design = createMockDesign({ shell: { wall: 9 } });
console.log("Design texture:", design.shell.texture);
console.log("Design period:", design.shell.period);
console.log("Design extra:", design.shell.extra);

console.log("\nTEXTURE_LIMITS.smooth:", TEXTURE_LIMITS.smooth);

const limits = TEXTURE_LIMITS[design.shell.texture];
console.log("\nSelected limits.period:", limits.period);

console.log("\n=== validateShellGeometry ===");
const result = validateShellGeometry(design);
console.log("params.period:", result.params.period);
console.log("params.depth:", result.params.depth);
console.log("vertexLimit:", result.params.vertexLimit);
console.log("estimatedVertices:", result.estimatedVertices);
console.log("overall:", result.overall);

console.log("\n=== toEstimationOpts ===");
const opts = toEstimationOpts(design);
console.log("opts.dia:", opts.dia);
console.log("opts.h:", opts.h);
console.log("opts.period:", opts.period);
console.log("opts.texture:", opts.texture);

console.log("\n=== estimateShellVertices ===");
const vertices = estimateShellVertices(opts, design.shape.id);
console.log("vertices:", vertices);