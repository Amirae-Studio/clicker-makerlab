import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement, StrictMode } from "react";
import { BoxGeometry } from "three";
import "tsx";

const { webglContext } = await import("../lib/webgl.ts");
const { createPreviewRenderer, renderCover } = await import("../lib/clickerPreview.ts");

test("the renderer uses a single request on the target canvas and handles unavailable WebGL", () => {
  const context = { isContextLost: () => false };
  let count = 0;
  const canvas = { getContext(type, options) {
    count++;
    assert.equal(type, "webgl2");
    assert.equal(options.preserveDrawingBuffer, false);
    return context;
  } };
  assert.equal(webglContext(canvas), context);
  assert.equal(count, 1);
  context.isContextLost = () => true;
  assert.equal(webglContext(canvas), null);
  assert.equal(webglContext({ getContext: () => null }), null);
  assert.equal(webglContext({ getContext() { throw new Error("blocked"); } }), null);
});

test("blocked startup falls back once under Strict Mode and removed canvases cannot trigger a retry", async t => {
  const { window } = new JSDOM("<main></main>");
  const frames = new Map();
  let frame = 0, blocked = 0, requests = 0;
  Object.assign(globalThis, {
    window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true,
    requestAnimationFrame: callback => { frames.set(++frame, callback); return frame; },
    cancelAnimationFrame: id => frames.delete(id),
  });
  const { createRoot } = await import("react-dom/client");
  const { SceneCanvas } = await import("../components/SceneCanvas.tsx");
  const root = createRoot(document.querySelector("main"));
  t.after(() => {
    act(() => root.unmount());
    window.close();
    for (const key of ["window", "document", "IS_REACT_ACT_ENVIRONMENT", "requestAnimationFrame", "cancelAnimationFrame"]) delete globalThis[key];
  });
  window.HTMLCanvasElement.prototype.getContext = () => { requests++; return null; };
  const mount = () => act(() => root.render(createElement(StrictMode, null,
    createElement(SceneCanvas, { active: true, onUnavailable: () => blocked++ }))));
  const lose = canvas => canvas.dispatchEvent(new window.Event("webglcontextlost"));
  mount();
  const canvas = document.querySelector("canvas");
  act(() => { for (const callback of frames.values()) callback(); });
  assert.equal(requests, 1);
  assert.equal(blocked, 1);
  act(() => root.render(null));
  lose(canvas);
  assert.equal(blocked, 1);
  mount();
  const retry = document.querySelector("canvas");
  assert.notEqual(retry, canvas);
  lose(retry);
  lose(retry);
  assert.equal(blocked, 2);
});

test("gallery thumbnails and MakerLab covers can be drawn without WebGL", t => {
  const fills = [];
  let requests = 0;
  const ctx = { translate() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    fill() { fills.push(this.fillStyle); } };
  globalThis.document = { createElement: () => ({
    getContext(type) { if (type === "2d") return ctx; requests++; return null; },
    toDataURL(type) { return "data:" + type; },
  }) };
  t.after(() => { delete globalThis.document; });
  const model = { parts: [
    { print: true, color: "red", geo: new BoxGeometry(12, 12, 8).translate(0, 0, 10).toNonIndexed() },
    { print: true, color: "blue", geo: new BoxGeometry(20, 20, 10) },
    { print: false, color: "orange", geo: new BoxGeometry() },
  ] };
  const gallery = createPreviewRenderer();
  assert.equal(gallery.render(model, {}), "data:image/webp");
  assert.equal(gallery.render(model, {}), "data:image/webp");
  gallery.dispose();
  assert.equal(requests, 1);
  assert.equal(renderCover(model, {}), "data:image/png");
  assert.deepEqual(fills, ["blue", "red", "blue", "red", "blue", "red"]);
});
