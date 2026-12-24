import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import "tsx";

const { renderStroke, switches } = await import("../lib/clickSound.ts");
const { pressDepth, MIN_PRESS_MS } = await import("../lib/press.ts");

test("a tap bottoms out and rebounds, while a hold stays down", () => {
  const tap = { downAt: 0, upAt: MIN_PRESS_MS };
  assert.equal(pressDepth(null, 0), 0);
  assert.equal(pressDepth(tap, 0), 0);
  assert.equal(pressDepth(tap, 32), 1);
  assert.equal(pressDepth(tap, 150), 0);
  assert.equal(pressDepth({ downAt: 0, upAt: Infinity }, 60000), 1);
  for (let t = 0; t < 150; t++) {
    const depth = pressDepth(tap, t);
    assert.ok(depth >= 0 && depth <= 1);
  }
});

test("every switch has a distinct press and a quieter return, with no early snap on linear switches", () => {
  const energy = data => data.reduce((sum, x) => sum + x * x, 0);
  for (const [name, profile] of Object.entries(switches)) {
    const down = renderStroke(name, "down", 48000);
    const up = renderStroke(name, "up", 48000);
    assert.ok(energy(down) > energy(up) && energy(up) > 0, name);
    assert.equal(energy(down.slice(0, 480)) === 0, profile.type === "Linear", name);
    for (const samples of [down, up]) {
      assert.ok(samples.every(x => Math.abs(x) < 1));
      assert.ok(Math.abs(samples.at(-1)) < 0.001);
    }
  }
});

test("holding a key counts once and a cancelled pointer releases only its own press", async t => {
  const { window } = new JSDOM("<main></main>");
  Object.assign(globalThis, { window, document: window.document, IS_REACT_ACT_ENVIRONMENT: true });
  const { createRoot } = await import("react-dom/client");
  const { PlayControls } = await import("../components/PlayControls.tsx");
  const root = createRoot(document.querySelector("main"));
  const pressRef = { current: null };
  let exits = 0;
  t.after(() => {
    act(() => root.unmount());
    window.close();
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.IS_REACT_ACT_ENVIRONMENT;
  });
  act(() => root.render(createElement(PlayControls, { pressRef, onExit: () => exits++ })));
  const surface = document.querySelector('[aria-label="Press your clicker"]');
  const send = event => act(() => { surface.dispatchEvent(event); });
  const key = (type, key, repeat = false) => send(new window.KeyboardEvent(type, { key, repeat, bubbles: true }));
  const pointer = (type, pointerId) => send(new window.PointerEvent(type, { pointerId, isPrimary: true, bubbles: true }));
  surface.setPointerCapture = () => {};

  key("keydown", " ");
  key("keydown", " ", true);
  assert.equal(surface.textContent, "1 click");
  assert.equal(pressRef.current.upAt, Infinity);
  key("keyup", " ");
  assert.ok(pressRef.current.upAt >= pressRef.current.downAt + MIN_PRESS_MS);

  act(() => document.querySelector('[aria-label^="MX Red"]').click());
  assert.equal(surface.textContent, "1 click");
  pointer("pointerdown", 1);
  assert.equal(pressRef.current.name, "Red");
  pointer("pointerup", 2);
  assert.equal(pressRef.current.upAt, Infinity);
  pointer("pointercancel", 1);
  assert.ok(Number.isFinite(pressRef.current.upAt));
  assert.equal(surface.textContent, "2 clicks");
  key("keydown", "Escape");
  assert.equal(exits, 1);
});
