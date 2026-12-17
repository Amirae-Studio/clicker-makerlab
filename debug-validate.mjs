// Debug validateParam function
import { validateParam, HARD_LIMITS, validateShellGeometry, toEstimationOpts, estimateShellVertices } from './lib/validate.ts';

// Test validateParam directly
console.log('Testing validateParam directly:');
const result = validateParam(9, { min: 0.8, max: 10, warningThreshold: 8 }, 'Wall thickness');
console.log('wall=9:', result);

// Test validateParam with wall=8.5
const result2 = validateParam(8.5, { min: 0.8, max: 10, warningThreshold: 8 }, 'Wall thickness');
console.log('wall=8.5:', result2);

// Test validateParam with wall=8
const result3 = validateParam(8, { min: 0.8, max: 10, warningThreshold: 8 }, 'Wall thickness');
console.log('wall=8:', result3);

// Test validateParam with wall=7.9
const result4 = validateParam(7.9, { min: 0.8, max: 10, warningThreshold: 8 }, 'Wall thickness');
console.log('wall=7.9:', result4);

// Test via validateShellGeometry
console.log('\nTesting via validateShellGeometry:');
const design = {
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
    wall: 9,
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
  },
  relief: {
    style: "flat",
    height: 0.6,
    bevel: 0.3,
    inset: 0.5,
    step: 0.2,
    lid: 0.8,
  },
  under: {
    floor: 2,
    text: "",
    font: "Inter",
    size: 8,
    feet: false,
    depth: 0.3,
  },
  texts: [],
  charm: {
    on: false,
    angle: 45,
    ring: 6,
    hole: 3,
    thick: 2,
    lift: 0.5,
  },
};

const validation = validateShellGeometry(design);
console.log('wallThickness:', validation.params.wallThickness);
console.log('overall:', validation.overall);
console.log('estimatedVertices:', validation.estimatedVertices);

// Also check what estimateShellVertices returns
const opts = toEstimationOpts(design);
console.log('opts:', opts);
const vertices = estimateShellVertices(opts, "circle");
console.log('vertices:', vertices);

// Check diameter test
console.log('\nTesting diameter:');
const design2 = {
  ...design,
  shape: { ...design.shape, size: 190 }
};
const validation2 = validateShellGeometry(design2);
console.log('diameter:', validation2.params.diameter);
console.log('overall:', validation2.overall);

// Check vertex limit test
console.log('\nTesting vertex limit:');
const design3 = {
  ...design,
  shape: { ...design.shape, size: 180, id: "bunny" },
  shell: { ...design.shell, texture: "bubbles", depth: 1.8, period: 2, extra: 40 }
};
const validation3 = validateShellGeometry(design3);
console.log('vertexLimit:', validation3.params.vertexLimit);
console.log('overall:', validation3.overall);
console.log('estimatedVertices:', validation3.estimatedVertices);