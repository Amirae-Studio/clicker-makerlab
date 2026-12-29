import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import "tsx";

const { removeShadows } = await import("../lib/shadows.ts");
const tracer = createRequire(import.meta.url)("image-to-svg/js/tracer.js");
const VectorEngine = tracer.VectorEngine ?? globalThis.VectorEngine;

const N = 300;
const WHITE = [255, 255, 255], BLACK = [12, 10, 14], SKIN = [253, 214, 170], SHADED = [214, 176, 136], BLUSH = [252, 170, 160];

/** Draw with soft edges: `paint` returns [r, g, b, a = 255] for a point. */
function picture(paint, n = N) {
  const px = new Uint8ClampedArray(n * n * 4), s = 4;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sum = [0, 0, 0, 0];
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const [r, g, b, a = 255] = paint((x + (i + 0.5) / s) * N / n, (y + (j + 0.5) / s) * N / n);
      sum[0] += r * a; sum[1] += g * a; sum[2] += b * a; sum[3] += a;
    }
    const o = (y * n + x) * 4;
    for (let c = 0; c < 3; c++) px[o + c] = sum[3] ? sum[c] / sum[3] : 0;
    px[o + 3] = sum[3] / (s * s);
  }
  return px;
}
const clean = (px, n = N) => { const out = px.slice(); removeShadows(out, n, n); return out; };
const at = (px, x, y) => [...px.slice((y * N + x) * 4, (y * N + x) * 4 + 4)];
const near = (a, b, d = 6) => b.every((v, i) => Math.abs(a[i] - v) <= d);
const count = (px, test) => { let k = 0; for (let i = 0; i < px.length; i += 4) if (px[i + 3] >= 128 && test(px[i], px[i + 1], px[i + 2])) k++; return k; };
const dark = px => count(px, (r, g, b) => r + g + b < 180);
const disc = (x, y, cx, cy, r) => Math.hypot(x - cx, y - cy) < r;
const trace = (px, colors) => {
  const engine = new VectorEngine();
  engine.load(N, N, px);
  return engine.process({ colors, blur: 0, minArea: 14, antialias: true, aaRadius: 1, mode: "curves", tolerance: 1, cornerAngle: 70,
    smoothing: 1, precision: 2, alphaThreshold: 128, stacking: "stacked", seed: 7 }, null, -1).palette;
};

/** An outlined face with hair, eyes, a blush and a mouth. */
function face(x, y, { shaded = false, back = () => WHITE } = {}) {
  if (!disc(x, y, 150, 140, 90)) return back(x, y);
  if (!disc(x, y, 150, 140, 84)) return BLACK;
  if (y < 95) return BLACK; // hair
  if (disc(x, y, 120, 135, 9) || disc(x, y, 180, 135, 9)) return BLACK;
  if (disc(x, y, 105, 162, 10) || disc(x, y, 195, 162, 10)) return BLUSH;
  if (Math.abs(y - 172) < 1.5 && Math.abs(x - 150) < 14) return BLACK;
  // a crescent of shading along the bottom
  return shaded && !disc(x, y, 150, 118, 84) ? SHADED : SKIN;
}
const dropShadow = (x, y) => {
  const d = Math.hypot(x - 165, y - 160) - 88, k = 1 - 0.45 * Math.min(1, Math.max(0, 1 - d / 14));
  return WHITE.map(v => v * k);
};

test("a drop shadow on the background goes, and the dark outline keeps its width", () => {
  const plain = picture(face), before = picture((x, y) => face(x, y, { back: dropShadow }));
  const after = clean(before);
  assert.ok(near(at(before, 225, 220), [140, 140, 140], 20), "the sample really has a shadow");
  assert.deepEqual(at(after, 225, 220), [255, 255, 255, 255]);
  // nothing grey is left beyond the soft edges a clean drawing has too
  const grey = px => count(px, (r, g, b) => r > 100 && r < 245 && Math.abs(r - g) < 6 && Math.abs(g - b) < 6);
  assert.ok(grey(before) > 4000 && grey(after) < grey(plain) + 500, `${grey(before)} ${grey(after)} ${grey(plain)}`);
  assert.ok(Math.abs(dark(after) - dark(before)) < dark(before) * 0.01, `${dark(before)} ${dark(after)}`);
  // so the shadow no longer takes one of the traced colours
  const greys = px => trace(px, 4).filter(c => c.r > 90 && c.r < 235 && Math.abs(c.r - c.b) < 12).length;
  assert.equal(greys(before), 1);
  assert.equal(greys(after), 0);
});

test("shading on the subject takes the lit colour, while hair, eyes, mouth and blush stay", () => {
  const before = picture((x, y) => face(x, y, { shaded: true })), after = clean(before);
  assert.ok(near(at(before, 150, 214), SHADED));
  assert.ok(near(at(after, 150, 214), SKIN));
  assert.ok(near(at(after, 150, 150), SKIN));
  for (const [x, y, c] of [[150, 80, BLACK], [120, 135, BLACK], [180, 135, BLACK], [150, 172, BLACK], [105, 162, BLUSH], [195, 162, BLUSH]]) {
    assert.ok(near(at(after, x, y), c), `${x},${y} ${at(after, x, y)}`);
  }
  assert.ok(Math.abs(dark(after) - dark(before)) < dark(before) * 0.01);
  const shades = px => trace(px, 6).filter(c => near([c.r, c.g, c.b], SHADED, 12)).length;
  assert.equal(shades(before), 1);
  assert.equal(shades(after), 0);
});

test("pictures without shadows are not touched", () => {
  const outline = picture(face);
  assert.deepEqual(clean(outline), outline);
  // black hair with a slightly lighter sheen on black, thin black lines, and a mid-green outline
  const hair = picture((x, y) => disc(x, y, 150, 150, 100) ? (y < 120 ? [44, 42, 50] : BLACK) : WHITE);
  assert.deepEqual(clean(hair), hair);
  const lines = picture((x, y) => x % 30 < 1.4 && y > 30 && y < 270 ? BLACK : WHITE);
  assert.deepEqual(clean(lines), lines);
  const leaf = picture((x, y) => disc(x, y, 150, 150, 80) ? disc(x, y, 150, 150, 74) && Math.abs(x - 150) > 2 ? [140, 215, 70] : [86, 150, 34] : WHITE);
  assert.deepEqual(clean(leaf), leaf);
});

test("a plain grey subject on white is a subject, not a shadow", () => {
  const cat = picture((x, y) => disc(x, y, 125, 130, 6) || disc(x, y, 175, 130, 6) ? BLACK : disc(x, y, 150, 150, 80) ? [165, 165, 168] : WHITE);
  assert.deepEqual(clean(cat), cat);
});

test("transparent pictures lose a see-through shadow and keep their outline", () => {
  const soft = (x, y) => { const d = Math.hypot(x - 165, y - 160) - 88; return [0, 0, 0, 170 * Math.min(1, Math.max(0, 1 - d / 14))]; };
  const before = picture((x, y) => face(x, y, { back: soft })), after = clean(before);
  assert.ok(at(before, 225, 220)[3] > 128);
  assert.equal(at(after, 225, 220)[3], 0);
  assert.ok(Math.abs(dark(after) - dark(picture((x, y) => face(x, y, { back: () => [0, 0, 0, 0] })))) < 400);
  const sticker = picture((x, y) => face(x, y, { back: () => [0, 0, 0, 0] }));
  assert.deepEqual(clean(sticker), sticker);
});

test("tiny and empty pictures are safe", () => {
  for (const n of [1, 2, 3, 5]) assert.equal(clean(new Uint8ClampedArray(n * n * 4).fill(200), n).length, n * n * 4);
  assert.ok(clean(new Uint8ClampedArray(8 * 8 * 4), 8).every(v => v === 0));
});
