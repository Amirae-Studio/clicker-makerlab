// Evens out shadows in a picture before it is traced, so they don't use up colours or become shapes.
// A shadow keeps the colour it falls on and only makes it darker, which is what every step looks for.
// Lines, spots and really dark areas (outlines, hair, eyes) are drawing, not shadow, and are left alone.

/** Shadows never get darker than this share of the lit colour. Darker than that is artwork. */
const DARKEST = { background: 0.42, subject: 0.55 };
/** How far the soft edge of an outline can reach (px). */
const RIM = 3;
/** Subject colours darker than this (0-255) are never treated as shading. */
const DARK = 62;

type RGB = [number, number, number];
const luma = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;

/** How a colour compares with a lit one: `k` is its brightness share, `off` how far its hue strays. */
function shade(lit: RGB, r: number, g: number, b: number) {
  const len2 = lit[0] ** 2 + lit[1] ** 2 + lit[2] ** 2 || 1;
  const k = (r * lit[0] + g * lit[1] + b * lit[2]) / len2;
  const off = Math.hypot(r - k * lit[0], g - k * lit[1], b - k * lit[2]) / Math.sqrt(len2);
  return { k, off };
}

/** Changes `px` (RGBA) in place. */
export function removeShadows(px: Uint8ClampedArray, w: number, h: number) {
  clearSoftShadow(px, w, h);
  const background = evenBackground(px, w, h);
  evenShading(px, w, h, background);
}

/** Transparent pictures: a shadow is a see-through dark area reaching in from the empty surroundings. */
function clearSoftShadow(px: Uint8ClampedArray, w: number, h: number) {
  const n = w * h, seen = new Uint8Array(n), queue: number[] = [];
  const add = (p: number) => {
    const o = p * 4, a = px[o + 3];
    if (seen[p] || a > 215 || (a > 8 && Math.max(px[o], px[o + 1], px[o + 2]) > 90)) return;
    seen[p] = 1; queue.push(p);
  };
  for (let p = 0; p < n; p++) if (px[p * 4 + 3] <= 8) add(p);
  if (!queue.length) return;
  for (let i = 0; i < queue.length; i++) eachNeighbour(queue[i], w, h, add);
  for (const p of queue) {
    if (px[p * 4 + 3] < 128) continue; // too faint for the tracer to see
    // the soft rim of a solid outline is not shadow
    let rim = false;
    eachNeighbour(p, w, h, q => { rim ||= !seen[q]; });
    if (!rim) px[p * 4 + 3] = 0;
  }
}

/** Cast and drop shadows: flood in from the picture's edge over anything that is the background, only darker.
 * Returns the pixels that belong to the background. */
function evenBackground(px: Uint8ClampedArray, w: number, h: number) {
  const n = w * h, mask = new Uint8Array(n);
  const edge: number[] = [];
  for (let x = 0; x < w; x++) edge.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) edge.push(y * w, y * w + w - 1);
  const solid = edge.filter(p => px[p * 4 + 3] >= 128);
  if (solid.length < edge.length * 0.5) return mask;
  const middle = (c: number) => solid.map(p => px[p * 4 + c]).sort((a, b) => a - b)[solid.length >> 1];
  const bg: RGB = [middle(0), middle(1), middle(2)];
  if (luma(...bg) < DARK) return mask; // no shadow shows on black

  const level = new Float32Array(n); // brightness against the background, 0 where the hue is different
  for (let p = 0; p < n; p++) {
    const o = p * 4;
    if (px[o + 3] < 128) continue;
    const { k, off } = shade(bg, px[o], px[o + 1], px[o + 2]);
    if (off <= 0.022 + 0.1 * Math.max(0, 1 - k)) level[p] = k;
  }
  if (solid.filter(p => level[p] > DARKEST.background).length < edge.length * 0.4) return mask; // no plain background

  const line = (p: number) => {
    // a thin dark stroke: clearly lighter on both sides
    const x = p % w, y = (p / w) | 0, up = level[p] + 0.2;
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
      const r = 3, x0 = x - dx * r, x1 = x + dx * r, y0 = y - dy * r, y1 = y + dy * r;
      if (Math.min(x0, x1, y0, y1) < 0 || Math.max(x0, x1) >= w || Math.max(y0, y1) >= h) continue;
      if (level[y0 * w + x0] > up && level[y1 * w + x1] > up) return true;
    }
    return false;
  };
  const gradual = (p: number) => {
    const x = p % w;
    const near = (q: number) => Math.abs(level[q] - level[p]) < 0.04;
    return (x < 3 || near(p - 3)) && (x > w - 4 || near(p + 3)) && (p < 3 * w || near(p - 3 * w)) && (p >= n - 3 * w || near(p + 3 * w));
  };
  const queue: number[] = [];
  const add = (p: number) => {
    if (mask[p] || level[p] < DARKEST.background) return;
    // Lighter areas join only where the light changes gradually, so a white sticker border or lettering
    // keeps its edge.
    if (level[p] > 1.02 && !gradual(p)) return;
    if (level[p] < 0.9 && line(p)) return;
    mask[p] = 1; queue.push(p);
  };
  for (const p of edge) add(p);
  for (let i = 0; i < queue.length; i++) eachNeighbour(queue[i], w, h, add);

  // Every shape has a soft rim that looks like a sliver of shadow. Real shadow reaches further out,
  // so start from there, and always leave the last pixel next to the shape.
  const rim = new Uint8Array(n);
  let front: number[] = [];
  for (let p = 0; p < n; p++) if (!mask[p] && px[p * 4 + 3] >= 128) front.push(p);
  for (let d = 1; d <= RIM; d++) {
    const next: number[] = [];
    for (const p of front) eachNeighbour(p, w, h, q => { if (mask[q] && !rim[q]) { rim[q] = d; next.push(q); } });
    front = next;
  }
  const uneven = (p: number) => mask[p] && Math.abs(level[p] - 1) > 0.025;
  const shadow = new Uint8Array(n);
  front = [];
  for (let p = 0; p < n; p++) if (uneven(p) && !rim[p]) { shadow[p] = 1; front.push(p); }
  for (let d = 0; d <= RIM; d++) {
    const next: number[] = [];
    for (const p of front) eachNeighbour(p, w, h, q => { if (uneven(q) && !shadow[q] && rim[q] !== 1) { shadow[q] = 1; next.push(q); } });
    front = next;
  }

  // A grey subject on white looks just like a shadow. If hardly anything else is left, it is the subject.
  let dim = 0, rest = 0;
  for (let p = 0; p < n; p++) {
    if (!mask[p]) rest += px[p * 4 + 3] >= 128 ? 1 : 0;
    else if (shadow[p] && level[p] < 0.93) dim++;
  }
  if (dim > n * 0.01 && dim > rest * 2) return mask.map((on, p) => on && level[p] >= 0.93 ? 1 : 0);
  for (let p = 0; p < n; p++) if (shadow[p]) paint(px, p, bg);
  return mask;
}

interface Patch { color: RGB; area: number; edge: number; open: number; against: number; radius: number; touch: Map<number, number>; into: number }

/** Shading on the subject: a darker patch that borders a lighter area of the same colour takes its colour. */
function evenShading(px: Uint8ClampedArray, w: number, h: number, skip: Uint8Array) {
  const n = w * h, size = Math.max(w, h);
  const label = clusters(px, n, skip);
  settleEdges(label, px, w, h);

  // connected patches of one colour
  const id = new Int32Array(n).fill(-1), patches: Patch[] = [], order = new Int32Array(n);
  for (let s = 0; s < n; s++) {
    if (label[s] < 0 || id[s] >= 0) continue;
    const me = patches.length;
    let end = 1;
    order[0] = s; id[s] = me;
    const visit = (q: number) => { if (id[q] < 0 && label[q] === label[s]) { id[q] = me; order[end++] = q; } };
    for (let i = 0; i < end; i++) eachNeighbour(order[i], w, h, visit);
    patches.push({ color: middleColor(px, order.subarray(0, end)), area: end, edge: 0, open: 0, against: 0, radius: 0, touch: new Map(), into: me });
  }
  const dist = depth(id, w, h);
  for (let p = 0; p < n; p++) {
    if (id[p] < 0) continue;
    const a = patches[id[p]], la = luma(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]);
    a.radius = Math.max(a.radius, dist[p]);
    if (dist[p] > 1) continue;
    a.edge++;
    let open = false, against = false;
    const seen: number[] = [];
    eachNeighbour(p, w, h, q => {
      open ||= id[q] < 0;
      if (id[q] < 0 || id[q] === id[p] || seen.includes(id[q])) return;
      seen.push(id[q]);
      against ||= luma(...patches[id[q]].color) < luma(...a.color) * 0.6;
      // a thin outline between two areas keeps them apart
      const dark = 0.82 * Math.min(luma(...a.color), luma(...patches[id[q]].color));
      if (la > dark && luma(px[q * 4], px[q * 4 + 1], px[q * 4 + 2]) > dark) a.touch.set(id[q], (a.touch.get(id[q]) ?? 0) + 1);
    });
    if (open) a.open++;
    if (against) a.against++;
  }

  // lightest first, so a gradient's bands join one after another
  const total = patches.map(p => p.area);
  const list = patches.map((_, i) => i).sort((a, b) => luma(...patches[b].color) - luma(...patches[a].color));
  for (const i of list) {
    const p = patches[i];
    if (p.area < Math.max(40, n * 0.0002) || luma(...p.color) < DARK) continue;
    if (p.area / p.edge < size * 0.015 && p.open > p.edge * 0.15) continue; // an outline, with the background right behind it
    const shared = new Map<number, number>();
    for (const [j, count] of p.touch) {
      const root = patches[j].into;
      if (root !== i && luma(...patches[root].color) > luma(...p.color)) shared.set(root, (shared.get(root) ?? 0) + count);
    }
    let best = -1, most = p.edge * 0.12;
    for (const [root, count] of shared) {
      if (count <= most) continue;
      const { k, off } = shade(patches[root].color, ...p.color);
      // Drawn shading often leans to a warmer or cooler hue, so allow more where it sits against an outline.
      // A blush leans the same way, but it has its base colour all round or keeps its strongest channel bright.
      const lit = patches[root].color, top = lit.indexOf(Math.max(...lit));
      const drawn = count < p.edge * 0.75 && p.against > p.edge * 0.15 && k > 0.72 && p.color[top] < lit[top] * 0.968;
      if (k < DARKEST.subject || off > (drawn ? Math.min(0.135, 0.068 + 0.5 * (1 - k)) : 0.045 + 0.15 * (1 - k))) continue;
      if (total[root] < p.area * 0.5) continue; // that is a highlight on this colour
      if (count > p.edge * 0.75 && p.radius < size * 0.02) continue; // a stroke or spot drawn on it
      best = root; most = count;
    }
    if (best < 0) continue;
    p.into = best; total[best] += p.area;
  }

  // a difference nobody can see is not worth touching
  const visible = (p: Patch) => shade(patches[p.into].color, ...p.color).k < 0.97;
  const lit = new Int32Array(n).fill(-1);
  for (let p = 0; p < n; p++) if (id[p] >= 0 && visible(patches[id[p]])) lit[p] = patches[id[p]].into;
  const changed = lit.slice();
  // the blended pixels on the lit side of the old border
  for (let r = 0; r < 3; r++) {
    const last = lit.slice();
    for (let p = 0; p < n; p++) if (last[p] >= 0) eachNeighbour(p, w, h, q => { if (lit[q] < 0 && id[q] === last[p]) lit[q] = last[p]; });
  }
  for (let p = 0; p < n; p++) {
    if (lit[p] < 0) continue;
    const to = patches[lit[p]].color, from = patches[id[p]].color, o = p * 4;
    // leave whatever is darker than the shading itself: outlines and the marks drawn on it
    if (luma(px[o], px[o + 1], px[o + 2]) < luma(...from) * 0.82) continue;
    if (changed[p] >= 0 || luma(px[o], px[o + 1], px[o + 2]) < luma(...to)) paint(px, p, to);
  }
}

/** Group the subject's colours, commonest first. */
function clusters(px: Uint8ClampedArray, n: number, skip: Uint8Array) {
  const bins = new Map<number, number>();
  const key = (o: number) => ((px[o] >> 3) << 10) | ((px[o + 1] >> 3) << 5) | (px[o + 2] >> 3);
  const label = new Int32Array(n).fill(-1);
  for (let p = 0; p < n; p++) if (!skip[p] && px[p * 4 + 3] >= 128) bins.set(key(p * 4), (bins.get(key(p * 4)) ?? 0) + 1);
  const seeds: RGB[] = [], of = new Map<number, number>();
  for (const [bin] of [...bins].sort((a, b) => b[1] - a[1] || a[0] - b[0])) {
    const c: RGB = [((bin >> 10) << 3) + 4, (((bin >> 5) & 31) << 3) + 4, ((bin & 31) << 3) + 4];
    let near = -1, best = 26 ** 2;
    seeds.forEach((s, i) => {
      const d = (s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2 + (s[2] - c[2]) ** 2;
      if (d < best) { best = d; near = i; }
    });
    if (near < 0) near = seeds.push(c) - 1;
    of.set(bin, near);
  }
  for (let p = 0; p < n; p++) if (!skip[p] && px[p * 4 + 3] >= 128) label[p] = of.get(key(p * 4))!;
  return label;
}

/** Blended edge pixels and noise join the solid neighbour they look most like. */
function settleEdges(label: Int32Array, px: Uint8ClampedArray, w: number, h: number) {
  const n = w * h, core = new Int32Array(n).fill(-1);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const p = y * w + x, l = label[p];
    if (l >= 0 && label[p - 1] === l && label[p + 1] === l && label[p - w] === l && label[p + w] === l &&
        label[p - w - 1] === l && label[p - w + 1] === l && label[p + w - 1] === l && label[p + w + 1] === l) core[p] = p;
  }
  let front: number[] = [];
  for (let p = 0; p < n; p++) if (core[p] >= 0) front.push(p);
  // each pixel remembers the solid pixel it came from
  while (front.length) {
    const next: number[] = [];
    for (const p of front) eachNeighbour(p, w, h, q => {
      if (label[q] < 0 || core[q] >= 0) return;
      let best = -1, d0 = Infinity;
      eachNeighbour(q, w, h, r => {
        const c = core[r];
        if (c < 0) return;
        const d = (px[c * 4] - px[q * 4]) ** 2 + (px[c * 4 + 1] - px[q * 4 + 1]) ** 2 + (px[c * 4 + 2] - px[q * 4 + 2]) ** 2;
        if (d < d0) { d0 = d; best = c; }
      });
      core[q] = best; next.push(q);
    });
    front = next;
  }
  for (let p = 0; p < n; p++) if (core[p] >= 0) label[p] = label[core[p]];
}

/** Distance of every pixel from the edge of its patch. */
function depth(id: Int32Array, w: number, h: number) {
  const n = w * h, d = new Int32Array(n), queue: number[] = [];
  for (let p = 0; p < n; p++) {
    if (id[p] < 0) continue;
    const x = p % w;
    let edge = x === 0 || x === w - 1 || p < w || p >= n - w;
    eachNeighbour(p, w, h, q => { edge ||= id[q] !== id[p]; });
    if (edge) { d[p] = 1; queue.push(p); }
  }
  for (let i = 0; i < queue.length; i++) eachNeighbour(queue[i], w, h, q => {
    if (id[q] >= 0 && !d[q]) { d[q] = d[queue[i]] + 1; queue.push(q); }
  });
  return d;
}

function middleColor(px: Uint8ClampedArray, pixels: Int32Array): RGB {
  const step = Math.max(1, Math.floor(pixels.length / 2000));
  const channel = (c: number) => {
    const v: number[] = [];
    for (let i = 0; i < pixels.length; i += step) v.push(px[pixels[i] * 4 + c]);
    return v.sort((a, b) => a - b)[v.length >> 1];
  };
  return [channel(0), channel(1), channel(2)];
}

function paint(px: Uint8ClampedArray, p: number, c: RGB) {
  px[p * 4] = c[0]; px[p * 4 + 1] = c[1]; px[p * 4 + 2] = c[2];
}

function eachNeighbour(p: number, w: number, h: number, f: (q: number) => void) {
  const x = p % w;
  if (x > 0) f(p - 1);
  if (x < w - 1) f(p + 1);
  if (p >= w) f(p - w);
  if (p < w * (h - 1)) f(p + w);
}
