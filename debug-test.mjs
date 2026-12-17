// Debug test to reproduce the failing test cases
import { validateShellGeometry, isSafeToBuild } from "./lib/validate.ts";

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
      angle: 45,
      ring: 6,
      hole: 3,
      thick: 2,
      lift: 0.5,
      ...overrides.charm,
    },
    ...overrides,
  };
}

// Test 1: warns when wall thickness approaching max
console.log("=== Test 1: warns when wall thickness approaching max ===");
const design1 = createMockDesign({ shell: { wall: 9 } });
const result1 = validateShellGeometry(design1);
console.log("Overall:", result1.overall);
console.log("wallThickness:", result1.params.wallThickness);
console.log("diameter:", result1.params.diameter);
console.log("extraHeight:", result1.params.extraHeight);
console.log("softEdge:", result1.params.softEdge);
console.log("depth:", result1.params.depth);
console.log("period:", result1.params.period);
console.log("vertexLimit:", result1.params.vertexLimit);
console.log("Estimated vertices:", result1.estimatedVertices);
console.log("");

// Test 2: warns when shell diameter approaching max
console.log("=== Test 2: warns when shell diameter approaching max ===");
const design2 = createMockDesign({ shape: { size: 190 } });
const result2 = validateShellGeometry(design2);
console.log("Overall:", result2.overall);
console.log("wallThickness:", result2.params.wallThickness);
console.log("diameter:", result2.params.diameter);
console.log("extraHeight:", result2.params.extraHeight);
console.log("softEdge:", result2.params.softEdge);
console.log("depth:", result2.params.depth);
console.log("period:", result2.params.period);
console.log("vertexLimit:", result2.params.vertexLimit);
console.log("Estimated vertices:", result2.estimatedVertices);
console.log("");

// Test 3: warns when approaching vertex limit
console.log("=== Test 3: warns when approaching vertex limit ===");
const design3 = createMockDesign({
  shape: { size: 180, id: "bunny" },
  shell: { texture: "bubbles", depth: 1.8, period: 2, extra: 40 },
});
const result3 = validateShellGeometry(design3);
console.log("Overall:", result3.overall);
console.log("wallThickness:", result3.params.wallThickness);
console.log("diameter:", result3.params.diameter);
console.log("extraHeight:", result3.params.extraHeight);
console.log("softEdge:", result3.params.softEdge);
console.log("depth:", result3.params.depth);
console.log("period:", result3.params.period);
console.log("vertexLimit:", result3.params.vertexLimit);
console.log("Estimated vertices:", result3.estimatedVertices);
console.log("MAX_VERTICES * 0.75:", 500000 * 0.75);
console.log("");

// Test 4: isSafeToBuild returns true for warning design
console.log("=== Test 4: isSafeToBuild returns true for warning design ===");
const design4 = createMockDesign({ shell: { wall: 9 } });
console.log("isSafeToBuild:", isSafeToBuild(design4));
console.log("Overall:", result1.overall);
console.log("");

// Test 5: handles zero values correctly
console.log("=== Test 5: handles zero values correctly ===");
const design5 = createMockDesign({ shell: { depth: 0, period: 0, extra: 0, soft: 0 } });
const result5 = validateShellGeometry(design5);
console.log("Overall:", result5.overall);
console.log("wallThickness:", result5.params.wallThickness);
console.log("diameter:", result5.params.diameter);
console.log("extraHeight:", result5.params.extraHeight);
console.log("softEdge:", result5.params.softEdge);
console.log("depth:", result5.params.depth);
console.log("period:", result5.params.period);
console.log("vertexLimit:", result5.params.vertexLimit);
console.log("Estimated vertices:", result5.estimatedVertices);