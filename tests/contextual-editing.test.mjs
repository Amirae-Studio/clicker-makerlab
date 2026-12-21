import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import "tsx";

const { buildModel } = await import("../lib/build.ts");
const { countMatchingTargets, applyPropertyWithScope } = await import("../lib/matching.ts");
const { loadModels, parseProjectFile, serializeProjectFile } = await import("../lib/models.ts");
const {
  addModelToSnapshot,
  createProjectModel,
  duplicateModelInSnapshot,
  getActiveModel,
  normalizeSnapshot,
  removeModelFromSnapshot,
  switchActiveModel,
} = await import("../lib/project.ts");
const { DEFAULT_DESIGN, starterDesign } = await import("../lib/types.ts");

function makeText(overrides = {}) {
  return {
    id: "txt-1",
    text: "HI",
    font: "Fredoka",
    color: "#111111",
    size: 8,
    x: 0,
    y: 0,
    rot: 0,
    height: 1.2,
    spacing: 0,
    halo: 0,
    haloColor: "#ffffff",
    surface: "lid",
    curve: 0,
    ...overrides,
  };
}

function makeArtwork(overrides = {}) {
  return {
    name: "star-icon",
    source: "vector",
    src: "data:image/svg+xml,<svg/>",
    width: 100,
    height: 100,
    preset: "logo",
    colors: 2,
    smoothing: 1,
    palette: [{ r: 255, g: 0, b: 0, count: 10 }],
    borderLabel: -1,
    mapping: [0],
    layers: [{ idx: 0, d: "M0 0h10v10H0z" }],
    recolor: {},
    lift: {},
    pieces: [
      { idx: 0, x: 2, y: 2 },
      { idx: 0, x: 8, y: 8 },
    ],
    quantId: 42,
    dropBg: false,
    ...overrides,
  };
}

function makeMultiModelSnapshot() {
  const m1 = createProjectModel({
    id: "m1",
    name: "Shared Name",
    design: {
      ...structuredClone(DEFAULT_DESIGN),
      texts: [
        makeText({ id: "t1", text: "A", surface: "lid", color: "#111111" }),
        makeText({ id: "t2", text: "B", surface: "lid", color: "#222222" }),
        makeText({ id: "t3", text: "U", surface: "underside", color: "#333333" }),
      ],
    },
    art: makeArtwork(),
  });
  const m2 = createProjectModel({
    id: "m2",
    name: "Shared Name",
    design: {
      ...structuredClone(DEFAULT_DESIGN),
      texts: [
        makeText({ id: "t4", text: "C", surface: "lid", color: "#444444" }),
        makeText({ id: "t5", text: "U2", surface: "underside", color: "#555555" }),
      ],
    },
    art: makeArtwork(),
  });
  const m3 = createProjectModel({
    id: "m3",
    name: "Shared Name",
    design: {
      ...structuredClone(DEFAULT_DESIGN),
      texts: [makeText({ id: "t6", text: "U3", surface: "underside", color: "#666666" })],
    },
    art: makeArtwork({ name: "different-art", quantId: 99 }),
  });

  return normalizeSnapshot({
    design: m1.design,
    art: m1.art,
    models: [m1, m2, m3],
    activeModelId: "m1",
  });
}

test("semantic matching and countMatchingTargets never match by name alone and fall back safely", () => {
  const snap = makeMultiModelSnapshot();

  // Artwork piece: m1 has 2 pieces, m2 matches (same artwork identity, 2 pieces), m3 has different art name/quantId
  const artSelected = {
    id: "m1:art-0-p0",
    modelId: "m1",
    partKey: "art-0-p0",
    semanticType: "artwork:piece",
    matchKey: "art:vector:star-icon:0",
    label: "Shared Name",
    stage: "lid",
    artRef: { idx: 0, piece: 0 },
  };
  assert.deepEqual(countMatchingTargets(snap, artSelected), {
    element: 1,
    model: 2,
    allModels: 4,
  });

  // Text on lid: m1 has 2 lid texts, m2 has 1 lid text, m3 has only underside text
  const textSelected = {
    id: "m1:txt-t1",
    modelId: "m1",
    partKey: "txt-t1",
    semanticType: "text",
    matchKey: "text:lid",
    label: "Shared Name",
    stage: "lid",
    textId: "t1",
  };
  assert.deepEqual(countMatchingTargets(snap, textSelected), {
    element: 1,
    model: 2,
    allModels: 3,
  });

  // Unsafe / unknown semantic key falls back to element-only even if models share the same name
  for (const bad of [
    { ...textSelected, semanticType: "", matchKey: "text:lid" },
    { ...textSelected, semanticType: "unknown", matchKey: "text:lid" },
    { ...textSelected, semanticType: "text", matchKey: "" },
    { ...textSelected, semanticType: "text", matchKey: "unknown" },
  ]) {
    assert.deepEqual(countMatchingTargets(snap, bad), {
      element: 1,
      model: 1,
      allModels: 1,
    });
    const patched = applyPropertyWithScope(snap, bad, "all-models", { color: "#ff0000" });
    // Only t1 in m1 should change; t2 in m1 and t4 in m2 must remain untouched
    assert.equal(patched.models[0].design.texts[0].color, "#ff0000");
    assert.equal(patched.models[0].design.texts[1].color, "#222222");
    assert.equal(patched.models[1].design.texts[0].color, "#444444");
  }

  // Sculpt parts only match models with the same starter, never by model name alone
  const paw1 = createProjectModel({ id: "p1", name: "Same", design: starterDesign("paw") });
  const paw2 = createProjectModel({ id: "p2", name: "Same", design: starterDesign("paw") });
  const cat1 = createProjectModel({ id: "c1", name: "Same", design: starterDesign("cat") });
  const sculptSnap = normalizeSnapshot({
    design: paw1.design,
    art: null,
    models: [paw1, paw2, cat1],
    activeModelId: "p1",
  });
  const clawSel = {
    id: "p1:sculpt-claws-0",
    modelId: "p1",
    partKey: "sculpt-claws-0",
    semanticType: "sculpt:claws",
    matchKey: "sculpt:claws",
    label: "Claws",
    stage: "shell",
  };
  assert.deepEqual(countMatchingTargets(sculptSnap, clawSel), {
    element: 1,
    model: 1,
    allModels: 2,
  });
});

test("3-level scope application updates color, size/scale, rotation, position, and material accurately", () => {
  let snap = makeMultiModelSnapshot();
  const artSelected = {
    id: "m1:art-0-p0",
    modelId: "m1",
    partKey: "art-0-p0",
    semanticType: "artwork:piece",
    matchKey: "art:vector:star-icon:0",
    label: "Star",
    stage: "lid",
    artRef: { idx: 0, piece: 0 },
  };

  // Seed material & transform on piece 0 of m1
  snap = applyPropertyWithScope(snap, artSelected, "element", {
    material: { finish: "glossy", roughness: 0.2 },
    position: { x: 3, y: 4, z: 0.5 },
  });

  // 1) Color at "element" scope preserves material & position, only touches piece 0
  const afterColor = applyPropertyWithScope(snap, artSelected, "element", { color: "#e11d48" });
  const m1p0 = afterColor.models[0].art.pieces[0];
  const m1p1 = afterColor.models[0].art.pieces[1];
  assert.equal(m1p0.color, "#e11d48");
  assert.deepEqual(m1p0.material, { finish: "glossy", roughness: 0.2 });
  assert.deepEqual(m1p0.transform, { posX: 3, posY: 4, posZ: 0.5 });
  assert.equal(m1p1.color, undefined);
  assert.equal(afterColor.models[1].art.pieces[0].color, undefined);

  // 2) Size / scale at "model" scope updates all pieces in m1 without touching m2
  const afterScale = applyPropertyWithScope(afterColor, artSelected, "model", {
    scale: { x: 1.5, y: 1.2, z: 2.0 },
  });
  assert.equal(afterScale.models[0].art.pieces[0].transform.scaleX, 1.5);
  assert.equal(afterScale.models[0].art.pieces[1].transform.scaleY, 1.2);
  assert.equal(afterScale.models[1].art.pieces[0].transform, undefined);

  // 3) Rotation at "element" scope preserves color & position
  const afterRot = applyPropertyWithScope(afterScale, artSelected, "element", {
    rotation: { x: 15, y: 0, z: 45 },
  });
  assert.equal(afterRot.models[0].art.pieces[0].color, "#e11d48");
  assert.equal(afterRot.models[0].art.pieces[0].transform.posX, 3);
  assert.equal(afterRot.models[0].art.pieces[0].transform.rotZ, 45);

  // 4) Position & Material at "all-models" scope merges material and updates matching models only
  const afterAll = applyPropertyWithScope(afterRot, artSelected, "all-models", {
    position: { x: 1, y: -2 },
    material: { metalness: 0.8 },
  });
  // m1 piece 0 keeps its existing finish/roughness and color while merging metalness & posX/posY
  assert.equal(afterAll.models[0].art.pieces[0].color, "#e11d48");
  assert.deepEqual(afterAll.models[0].art.pieces[0].material, {
    finish: "glossy",
    roughness: 0.2,
    metalness: 0.8,
  });
  assert.equal(afterAll.models[0].art.pieces[0].transform.posX, 1);
  assert.equal(afterAll.models[0].art.pieces[0].transform.posZ, 0.5);
  // m2 pieces also updated
  assert.equal(afterAll.models[1].art.pieces[0].transform.posX, 1);
  assert.equal(afterAll.models[1].art.pieces[1].material.metalness, 0.8);
  // m3 has different artwork, so untouched
  assert.equal(afterAll.models[2].art.pieces[0].transform, undefined);

  // Text size/rotation/position/material across scopes
  const textSel = {
    id: "m1:txt-t1",
    modelId: "m1",
    partKey: "txt-t1",
    semanticType: "text",
    matchKey: "text:lid",
    label: "Text",
    stage: "lid",
    textId: "t1",
  };
  const afterText = applyPropertyWithScope(afterAll, textSel, "all-models", {
    size: 12,
    rotation: { z: 30 },
    position: { x: 4, y: -3 },
    material: { finish: "satin" },
  });
  assert.equal(afterText.models[0].design.texts[0].size, 12);
  assert.equal(afterText.models[0].design.texts[1].rot, 30);
  assert.equal(afterText.models[1].design.texts[0].x, 4);
  assert.deepEqual(afterText.models[1].design.texts[0].material, { finish: "satin" });
  // Underside text on m1, m2, m3 untouched
  assert.equal(afterText.models[0].design.texts[2].size, 8);
  assert.equal(afterText.models[2].design.texts[0].size, 8);
});

test("multi-model project operations create, add, duplicate, switch, and remove safely", () => {
  const m1 = createProjectModel({ id: "m1", name: "Base" });
  let snap = normalizeSnapshot({
    design: m1.design,
    art: null,
    models: [m1],
    activeModelId: "m1",
  });
  assert.equal(snap.models.length, 1);
  assert.equal(snap.activeModelId, "m1");

  // Refuses to remove the last remaining model
  const afterFailedRemove = removeModelFromSnapshot(snap, "m1");
  assert.equal(afterFailedRemove.models.length, 1);

  // Add a second model and activate it
  snap = addModelToSnapshot(snap, { id: "m2", name: "Second", design: starterDesign("cat") });
  assert.equal(snap.models.length, 2);
  assert.equal(snap.activeModelId, "m2");
  assert.equal(snap.design.starter, "cat");

  // Duplicate active model (deep clone)
  snap = duplicateModelInSnapshot(snap);
  assert.equal(snap.models.length, 3);
  const dup = getActiveModel(snap);
  assert.equal(dup.name, "Second Copy");
  assert.notEqual(dup.id, "m2");
  dup.design.colors.shell = "#000000";
  assert.notEqual(snap.models[1].design.colors.shell, "#000000");

  // Switch active model back to m1
  snap = switchActiveModel(snap, "m1");
  assert.equal(snap.activeModelId, "m1");
  assert.equal(snap.design.starter, null);

  // Remove active model m1 -> activates adjacent model m2
  snap = removeModelFromSnapshot(snap, "m1");
  assert.equal(snap.models.length, 2);
  assert.equal(snap.activeModelId, "m2");
  assert.equal(snap.design.starter, "cat");
});

test("transactional undo/redo, cancel, and v1/v2 project file serialization", () => {
  const base = makeMultiModelSnapshot();
  const lidSel = {
    id: "m1:lid",
    modelId: "m1",
    partKey: "lid",
    semanticType: "structure:lid",
    matchKey: "structure:lid",
    label: "Button top",
    stage: "lid",
  };

  // Simulate transactional edit: preview/apply produces new immutable snapshot; cancel restores `base`
  const undoStack = [base];
  const edited = applyPropertyWithScope(base, lidSel, "model", {
    color: "#3b82f6",
    material: { finish: "metallic", metalness: 0.9, roughness: 0.15 },
    scale: 1.05,
  });

  // Cancel before commit -> base is untouched
  assert.equal(base.models[0].design.colors.lid, DEFAULT_DESIGN.colors.lid);
  assert.equal(base.models[0].design.elementOverrides, undefined);

  // Commit -> undo -> redo
  const redoStack = [];
  const committed = edited;
  assert.equal(committed.models[0].design.colors.lid, "#3b82f6");
  assert.deepEqual(committed.models[0].design.elementOverrides?.lid?.material, {
    finish: "metallic",
    metalness: 0.9,
    roughness: 0.15,
  });

  // Undo restores exact prior snapshot
  redoStack.push(committed);
  const undone = undoStack.pop();
  assert.equal(undone.models[0].design.colors.lid, DEFAULT_DESIGN.colors.lid);
  assert.equal(undone.models[0].design.elementOverrides, undefined);

  // Redo restores committed snapshot
  const redone = redoStack.pop();
  assert.equal(redone.models[0].design.colors.lid, "#3b82f6");

  // Serialize v2 & parse round-trip preserves models, activeModelId, and elementOverrides
  const v2Payload = serializeProjectFile("My Multi Project", redone);
  assert.equal(v2Payload.v, 2);
  assert.equal(v2Payload.models.length, 3);
  const parsedV2 = parseProjectFile(JSON.stringify(v2Payload));
  assert.equal(parsedV2.version, 2);
  assert.equal(parsedV2.name, "My Multi Project");
  assert.equal(parsedV2.snapshot.activeModelId, "m1");
  assert.equal(parsedV2.snapshot.models[0].design.colors.lid, "#3b82f6");
  assert.equal(parsedV2.snapshot.models[0].design.elementOverrides?.lid?.transform?.scale, 1.05);

  // Parse legacy v1 single-model payload
  const parsedV1 = parseProjectFile(
    JSON.stringify({
      v: 1,
      name: "Legacy",
      design: { ...DEFAULT_DESIGN, colors: { ...DEFAULT_DESIGN.colors, shell: "#10b981" } },
      art: null,
    }),
  );
  assert.equal(parsedV1.version, 1);
  assert.equal(parsedV1.snapshot.models.length, 1);
  assert.equal(parsedV1.snapshot.design.colors.shell, "#10b981");
});

test("repeated procedural sculpt sub-elements have distinct instanceId/key and shared semanticType/matchKey", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (file) => new Response(readFileSync("public" + file));
  const models = await loadModels().finally(() => {
    globalThis.fetch = originalFetch;
  });

  // Macaron sprinkles
  const macDesign = starterDesign("macaron");
  macDesign.sculpt.sprinkles = 10;
  const macModel = buildModel({
    design: macDesign,
    art: null,
    artGeo: null,
    fonts: new Map(),
    models,
    lockedOutline: null,
    tile: null,
  });
  const sprinkles = macModel.parts.filter((p) => p.semanticType === "sculpt:sprinkles");
  assert.ok(sprinkles.length >= 2, "expected multiple macaron sprinkle parts");
  assert.equal(new Set(sprinkles.map((p) => p.key)).size, sprinkles.length);
  assert.equal(new Set(sprinkles.map((p) => p.instanceId)).size, sprinkles.length);
  assert.ok(sprinkles.every((p) => p.matchKey === "sculpt:sprinkles"));

  // Mushroom spots
  const mushDesign = starterDesign("mushroom");
  mushDesign.sculpt.spots = 10;
  const mushModel = buildModel({
    design: mushDesign,
    art: null,
    artGeo: null,
    fonts: new Map(),
    models,
    lockedOutline: null,
    tile: null,
  });
  const spots = mushModel.parts.filter((p) => p.semanticType === "sculpt:spots");
  assert.ok(spots.length >= 2, "expected multiple mushroom spot parts");
  assert.equal(new Set(spots.map((p) => p.key)).size, spots.length);
  assert.equal(new Set(spots.map((p) => p.instanceId)).size, spots.length);
  assert.ok(spots.every((p) => p.matchKey === "sculpt:spots"));
});

test("socket protection ignores size, scale, transform, lift, designSize, and artScale", () => {
  const m1 = createProjectModel({
    id: "m1",
    name: "Socket Test",
    design: { ...structuredClone(DEFAULT_DESIGN), shape: { ...DEFAULT_DESIGN.shape, size: 42, artScale: 1 } },
  });
  const snap = normalizeSnapshot({
    design: m1.design,
    art: null,
    models: [m1],
    activeModelId: "m1",
  });
  const socketSel = {
    id: "m1:socket",
    modelId: "m1",
    partKey: "socket",
    semanticType: "structure:socket",
    matchKey: "structure:socket",
    label: "Switch socket",
    stage: "shell",
  };

  const patched = applyPropertyWithScope(snap, socketSel, "all-models", {
    size: 2,
    scale: 1.8,
    rotation: { x: 10, y: 20, z: 30 },
    position: { x: 5, y: 6, z: 7 },
    transform: { scale: 1.5, posX: 3 },
    lift: 2.5,
    designSize: 64,
    artScale: 1.4,
  });

  assert.equal(patched.design.shape.size, 42);
  assert.equal(patched.design.shape.artScale, 1);
  assert.equal(patched.design.elementOverrides?.socket, undefined);
});

test("shell designSize resizes shell/lid while keeping socket bounds invariant", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (file) => new Response(readFileSync("public" + file));
  const models = await loadModels().finally(() => {
    globalThis.fetch = originalFetch;
  });

  const baseDesign = {
    ...structuredClone(DEFAULT_DESIGN),
    shape: { ...DEFAULT_DESIGN.shape, id: "round", size: 40 },
  };
  const m1 = createProjectModel({ id: "m1", name: "Round", design: baseDesign });
  const snap = normalizeSnapshot({
    design: m1.design,
    art: null,
    models: [m1],
    activeModelId: "m1",
  });
  const shellSel = {
    id: "m1:shell",
    modelId: "m1",
    partKey: "shell",
    semanticType: "structure:shell",
    matchKey: "structure:shell",
    label: "Shell",
    stage: "shell",
  };

  const resized = applyPropertyWithScope(snap, shellSel, "model", { designSize: 60 });
  assert.equal(resized.design.shape.size, 60);

  const built40 = buildModel({
    design: snap.design,
    art: null,
    artGeo: null,
    fonts: new Map(),
    models,
    lockedOutline: null,
    tile: null,
  });
  const built60 = buildModel({
    design: resized.design,
    art: null,
    artGeo: null,
    fonts: new Map(),
    models,
    lockedOutline: null,
    tile: null,
  });

  const span = (part) => [
    part.bounds.max[0] - part.bounds.min[0],
    part.bounds.max[1] - part.bounds.min[1],
    part.bounds.max[2] - part.bounds.min[2],
  ];
  const shell40 = built40.parts.find((p) => p.key === "shell");
  const shell60 = built60.parts.find((p) => p.key === "shell");
  const socket40 = built40.parts.find((p) => p.key === "socket");
  const socket60 = built60.parts.find((p) => p.key === "socket");

  assert.ok(span(shell60)[0] > span(shell40)[0] + 15, "shell width should grow with designSize");
  for (let axis = 0; axis < 3; axis++) {
    assert.ok(
      Math.abs(span(socket60)[axis] - span(socket40)[axis]) < 1e-4,
      `socket axis ${axis} span must stay invariant`,
    );
  }
});

test("artwork artScale updates design.shape.artScale without altering Depth Mode, shell, lid, or socket", () => {
  const baseDesign = {
    ...structuredClone(DEFAULT_DESIGN),
    shape: { ...DEFAULT_DESIGN.shape, id: "round", size: 42, artScale: 1 },
    relief: { ...DEFAULT_DESIGN.relief, style: "pop", height: 1.4, step: 0.4, bevel: 0.8 },
  };
  const m1 = createProjectModel({
    id: "m1",
    name: "Art Test",
    design: baseDesign,
    art: makeArtwork(),
  });
  const snap = normalizeSnapshot({
    design: m1.design,
    art: m1.art,
    models: [m1],
    activeModelId: "m1",
  });
  const artSel = {
    id: "m1:art-0-p0",
    modelId: "m1",
    partKey: "art-0-p0",
    semanticType: "artwork:piece",
    matchKey: "art:vector:star-icon:0",
    label: "Star",
    stage: "lid",
    artRef: { idx: 0, piece: 0 },
  };

  const patched = applyPropertyWithScope(snap, artSel, "model", { artScale: 1.35 });
  assert.equal(patched.design.shape.artScale, 1.35);
  assert.equal(patched.design.shape.size, 42);
  assert.deepEqual(patched.design.relief, baseDesign.relief);
  assert.equal(patched.design.elementOverrides?.shell, undefined);
  assert.equal(patched.design.elementOverrides?.lid, undefined);
  assert.equal(patched.design.elementOverrides?.socket, undefined);
});

test("switch mechanical and fit verification across stem/dome modes and 30/42/70 mm sizes", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (file) => new Response(readFileSync("public" + file));
  const models = await loadModels().finally(() => {
    globalThis.fetch = originalFetch;
  });

  const span = (part) => [
    part.bounds.max[0] - part.bounds.min[0],
    part.bounds.max[1] - part.bounds.min[1],
    part.bounds.max[2] - part.bounds.min[2],
  ];

  for (const kind of ["stem", "dome"]) {
    let baselineSocketSpan = null;
    for (const size of [30, 42, 70]) {
      const design = {
        ...structuredClone(DEFAULT_DESIGN),
        shape: { ...DEFAULT_DESIGN.shape, id: "round", size },
        mech: { ...DEFAULT_DESIGN.mech, kind },
        fit: { ...DEFAULT_DESIGN.fit, fuse: kind === "dome" ? false : DEFAULT_DESIGN.fit.fuse },
      };
      const built = buildModel({
        design,
        art: null,
        artGeo: null,
        fonts: new Map(),
        models,
        lockedOutline: null,
        tile: null,
      });

      if (size >= 42) {
        assert.deepEqual(built.warnings, [], `${kind} ${size}mm should have zero warnings`);
      }

      const socket = built.parts.find((p) => p.key === "socket");
      const lid = built.parts.find((p) => p.key === "lid");
      assert.ok(socket && socket.geo.attributes.position.count > 0, `${kind} ${size}mm socket missing`);
      assert.ok(lid && lid.geo.attributes.position.count > 0, `${kind} ${size}mm lid missing`);
      assert.ok(socket.geo.attributes.position.array.every(Number.isFinite));
      assert.ok(lid.geo.attributes.position.array.every(Number.isFinite));

      const sSpan = span(socket);
      assert.ok(sSpan.every((v) => v > 0), `${kind} ${size}mm socket must have positive dimensions`);
      if (!baselineSocketSpan) {
        baselineSocketSpan = sSpan;
      } else {
        for (let axis = 0; axis < 3; axis++) {
          assert.ok(
            Math.abs(sSpan[axis] - baselineSocketSpan[axis]) < 1e-4,
            `${kind} ${size}mm socket axis ${axis} must stay constant`,
          );
        }
      }

      if (kind === "dome") {
        const cap = built.parts.find((p) => p.key === "cap");
        assert.ok(cap && cap.geo.attributes.position.count > 0, `dome ${size}mm cap missing`);
        assert.ok(cap.geo.attributes.position.array.every(Number.isFinite));
        assert.ok(span(cap).every((v) => v > 0));
      }

      assert.ok(built.dims.travel >= 4, `${kind} ${size}mm travel should be >= 4mm`);
      assert.ok(built.dims.lidZ > built.dims.shellH, `${kind} ${size}mm lidZ must clear shellH`);
      assert.ok(
        Math.abs((built.dims.lidZ - built.dims.shellH) - built.dims.travel) < 1e-3,
        `${kind} ${size}mm lidZ - shellH should match travel`,
      );
    }
  }
});
