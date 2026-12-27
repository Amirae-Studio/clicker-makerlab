"""Sculpt the ice cream tops and toppings for the ice cream starters.

Run from the project root (Blender 4.4 or newer, which bundles OpenVDB):

  Blender -b --factory-startup -P tools/blender/ice_cream.py -- public/models/ice-cream [name ...]

Every solid is a signed distance field, meshed by OpenVDB and reduced with
Blender's Decimate modifier, so each part comes out closed. Names limit the
run to some of: soft twist scoop-over scoop-in double-over double-in toppers.

Units: the button is 20 units in radius and its top is z = 0. Up to NECK the
ice cream slides inside the cone, so nothing there may pass r = 20.
Front is -Y.

Scoops come in two fits, so no neck ever shows between ice cream and rim:
  -in    a ball narrower than a cup's opening, which sinks into it.
  -over  a ball wider than the cone. Its ruffle is a skirt hanging outside the
         rim, with a groove between SKIRT and the core for the rim to rise in.
         The app stretches the groove (lib/iceCream.ts) to suit each cone.
"""
import json
import struct
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
import openvdb

NECK = 7.4
# The groove under an -over scoop. Keep in step with HOOD in lib/iceCream.ts.
CORE, SKIRT, HEM, CEILING = 19.7, 23.8, -6.5, 7.8
QUANT = 0.002
TAU = 2 * np.pi


# ---------------------------------------------------------------- fields
class Field:
    """Sample points, with the polar coordinates most shapes need."""

    def __init__(self, lo, hi, pitch):
        self.lo, self.pitch = np.array(lo, float), pitch
        axes = [np.arange(a, b + pitch, pitch, dtype=np.float32) for a, b in zip(lo, hi)]
        self.x, self.y, self.z = np.meshgrid(*axes, indexing="ij")
        self.r = np.hypot(self.x, self.y)
        self.a = np.arctan2(self.y, self.x)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k / 4


def smax(a, b, k):
    return -smin(-a, -b, k)


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(x, y, z, seed):
    """Smooth lattice noise in about -1..1."""
    table = np.random.default_rng(seed).uniform(-1, 1, (32, 32, 32)).astype(np.float32)
    out = 0
    cell, frac = [], []
    for v in (x, y, z):
        f = np.floor(v)
        t = v - f
        cell.append(f.astype(np.int32))
        frac.append(t * t * t * (t * (6 * t - 15) + 10))
    for i in (0, 1):
        for j in (0, 1):
            for k in (0, 1):
                w = 1
                for t, on in zip(frac, (i, j, k)):
                    w = w * (t if on else 1 - t)
                out = out + w * table[(cell[0] + i) & 31, (cell[1] + j) & 31, (cell[2] + k) & 31]
    return out


def ball(f, c, r):
    return np.sqrt((f.x - c[0]) ** 2 + (f.y - c[1]) ** 2 + (f.z - c[2]) ** 2) - r


def ellipsoid(x, y, z, r):
    k = np.sqrt((x / r[0]) ** 2 + (y / r[1]) ** 2 + (z / r[2]) ** 2)
    return (k - 1) * min(r)


def rope(f, points, k=0):
    """A tapered tube through (x, y, z, radius) points."""
    d = None
    for a, b in zip(points, points[1:]):
        a, b = np.array(a, float), np.array(b, float)
        v = b[:3] - a[:3]
        t = ((f.x - a[0]) * v[0] + (f.y - a[1]) * v[1] + (f.z - a[2]) * v[2]) / (v @ v)
        t = np.clip(t, 0, 1)
        e = np.sqrt((f.x - a[0] - t * v[0]) ** 2 + (f.y - a[1] - t * v[1]) ** 2 + (f.z - a[2] - t * v[2]) ** 2)
        e = e - (a[3] + t * (b[3] - a[3]))
        d = e if d is None else (smin(d, e, k) if k else np.minimum(d, e))
    return d


def spline(points, n=10):
    """Catmull-Rom through control points of any dimension."""
    p = np.array([points[0], *points, points[-1]], float)
    out = []
    for i in range(1, len(p) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = p[i - 1:i + 3]
            out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return [*map(tuple, out), tuple(p[-1])]


# ---------------------------------------------------------------- ice cream
def lobes(phase, soft=.03):
    """Rounded folds that meet in a tight valley, as piped through a star tip."""
    c = np.cos(phase / 2)
    return np.sqrt(c * c + soft)


def dome(z, r, h, p, q):
    return r * np.maximum(1 - np.clip(z / h, 0, 1) ** p, 0) ** q


def crags(f, centre, seed, amount=1.0):
    """The torn, dragged surface a scoop leaves: long pits lying along the
    direction of travel over soft lumps and a little crystal grain."""
    x, y, z = f.x - centre[0], f.y - centre[1], f.z - centre[2]
    lump = noise(x * .11, y * .11, z * .13, seed)
    warp = 1.6 * noise(x * .13, y * .13, z * .13, seed + 1)
    tear = noise(x * .17, y * .17, z * .47 + warp, seed + 2)
    small = noise(x * .34, y * .34, z * .85 + warp, seed + 3)
    grain = noise(x * .95, y * .95, z * 1.2, seed + 4)
    pits = 1.5 * step(.14, .5, tear) + .65 * step(.2, .55, small)
    return amount * (pits - .55 * lump + .1 * grain)


def ruffle(f, centre, radius, z, width, height, seed, folds=0):
    """The collar squeezed out around a scoop. The lower face slopes up at
    about 45 degrees so it prints without supports."""
    x, y = f.x - centre[0], f.y - centre[1]
    r, a = np.hypot(x, y), np.arctan2(y, x)
    u, v = np.cos(a), np.sin(a)
    wave = noise(3.1 * u, 3.1 * v, 0 * u, seed) + .5 * noise(6.3 * u, 6.3 * v, 0 * u + 5, seed)
    lift = noise(2.7 * u, 2.7 * v, 0 * u + 9, seed)
    # Uneven gathers, as the scoop squeezes the ice cream out over a rim.
    wave = wave + folds * np.cos(13 * a + 2.2 * noise(1.9 * u, 1.9 * v, 0 * u + 3, seed))
    rr = r - radius - 1.15 * wave
    zz = f.z - z - .75 * lift
    body = (np.sqrt((rr / width) ** 2 + (zz / height) ** 2) - 1) * min(width, height)
    return body


def scoop(f, centre, r, seed, collar, folds=0, rough=.55):
    d = ball(f, centre, r) + crags(f, centre, seed)
    radius, z, w, h = collar
    ring = ruffle(f, centre, radius, z, w, h, seed + 7, folds) + rough * crags(f, centre, seed + 20)
    return smin(d, ring, 1.3)


def hood(f, d):
    """Hollow a scoop so that it caps the cone. Returns the solid and its skin."""
    # The groove's roof is a 45 degree gable, so it prints without supports.
    middle, half = (CORE + SKIRT) / 2, (SKIRT - CORE) / 2
    groove = np.maximum(np.abs(f.r - middle) - half, (f.z - CEILING + np.abs(f.r - middle) - half) * .71)
    # Torn pits may not break through into it.
    cover = np.maximum(groove - 1.5, f.r - SKIRT - 1.5)
    skin = np.maximum(smin(d, cover, 1), HEM - f.z)
    solid = np.maximum(skin, -groove)
    # Inside the groove only the core reaches down, to the top of the button.
    return np.maximum(solid, np.where(f.r < middle, -f.z, -99)), skin


def sunk(f, d):
    """Keep a scoop inside the bore at every height, and flat on the button."""
    return np.maximum(smax(d, f.r - 19.75, .3), -f.z)


def slide(f, d):
    """Trim to the bore below the neck, and to the flat top of the button."""
    core = smax(d, f.r - 19.75, .3)
    # Above the neck the limit opens at 45 degrees, giving the collar a
    # self-supporting underside.
    flare = (f.r - 19.75 - np.maximum(0, f.z - NECK)) * .71
    return np.maximum(np.where(f.z > NECK, smax(d, flare, 1.1), core), -f.z)


def soft(f):
    """Machine-piped soft serve: shallow folds climbing to a curled peak."""
    h = 36.5
    p = dome(f.z, 19.2, h, 1.62, .78)
    fade = step(-1, 5, f.z) * (1 - .55 * step(24, 36, f.z))
    phase = 6 * f.a - TAU * f.z / 6.6 - 1.2 * np.sin(f.z * .09)
    fold = lobes(phase)
    bulge = p * (1 + .035 * np.sin(f.z * .38)) - 1.95 * fade * (1 - fold) * np.clip(p / 9, .25, 1)
    slope = 1.18 + .5 * step(26, 37, f.z)
    d = (f.r - bulge) / slope
    d = np.where(f.z > h, np.maximum(d, f.z - h), d)
    curl = spline([(0, 0, 25, 7), (-1, 0, 31, 5.6), (-1.1, 0, 35.5, 4.4), (.4, 0, 39, 3.5), (3.5, 0, 40.6, 2.9),
                   (6.7, 0, 39.1, 2.55), (8.4, 0, 35.9, 2.2), (8.5, 0, 32.6, 1.8), (7.9, 0, 29.4, 1.4)], 7)
    d = smin(d, rope(f, curl), 2.2)
    return {"crown": slide(f, d)}, {"fold": np.cos(phase / 2)}


def twist(f):
    """Star-nozzle swirl: eight deep folds wound into a softened point."""
    h = 40
    p = dome(f.z - 5, 19.7, h - 5, 1.5, .78)
    turn = 2.5 * (np.clip(f.z, 0, h) / h) ** 1.2
    fade = step(3.2, 9, f.z)
    phase = 8 * (f.a - turn)
    fold = lobes(phase, .02)
    d = (f.r - p * (1 - .3 * fade * (1 - fold))) / 1.28
    d = np.where(f.z > h, np.maximum(d, f.z - h), d)
    d = smin(d, rope(f, spline([(0, 0, 30, 4), (.1, 0, 36.5, 2.5), (.7, 0, 40.6, 1.6), (1.7, 0, 42.4, 1.15)], 6)), 1.6)
    return {"crown": slide(f, d)}, {"fold": np.cos(phase / 2)}


def scoop_over(f):
    d, skin = hood(f, scoop(f, (0, 0, 7.6), 25.2, 14, (25.2, -1.3, 5.3, 6.5), .75, .3))
    return {"crown": d}, {"dip": skin, "skin": skin}


def scoop_in(f):
    c = (0, 0, 5.4)
    return {"crown": sunk(f, ball(f, c, 19.75) + .85 * crags(f, c, 11))}, {}


def double_over(f):
    a, b = (0, 0, 6.5), (.8, 0, 33.4)
    low, skin = hood(f, scoop(f, a, 25, 31, (25.2, -1.3, 5.1, 6.5), .75, .3))
    high = np.maximum(scoop(f, b, 19, 52, (17.2, 24.6, 4.1, 3.2)), 17 - f.z)
    return {"crown": low, "second": high}, {"dip": high, "skin": np.minimum(skin, high)}


def double_in(f):
    a, b = (0, 0, 6), (.8, 0, 26.7)
    low = sunk(f, ball(f, a, 19.4) + .85 * crags(f, a, 31))
    high = np.maximum(scoop(f, b, 15.4, 52, (13.9, 19.5, 3.5, 2.6)), 12 - f.z)
    return {"crown": low, "second": high}, {"dip": high}


SHAPES = {
    "soft": (soft, 46, (17, 7.4)), "twist": (twist, 45, (20, 8)),
    "scoop-over": (scoop_over, 36, (20, 8)), "scoop-in": (scoop_in, 29, (16, 5)),
    "double-over": (double_over, 56, (36, 8)), "double-in": (double_in, 45, (28.5, 6.5)),
}


def dipped(f, d, level, length, seed):
    """A set coating with runs of different lengths. The bead at the end of
    each run is thicker, like chocolate that has just stopped flowing."""
    rng = np.random.default_rng(seed)
    count = 9
    edge, bead = np.full_like(f.z, level), np.zeros_like(f.z)
    for i in range(count):
        at = TAU * (i + rng.uniform(-.24, .24)) / count
        wide = rng.uniform(.15, .23)
        run = length * (.35 + .65 * rng.random()) if i % 2 else length * rng.uniform(.08, .35)
        away = np.abs((f.a - at + np.pi) % TAU - np.pi) / wide
        edge = np.minimum(edge, level - run * np.exp(-away ** 4) + .25)
        bead = np.maximum(bead, np.exp(-away ** 2 * 1.5) * np.exp(-((f.z - level + run - 1.8) / 1.9) ** 2))
    thick = .92 + .5 * bead
    return smax(smax(d - thick, -(d + .85), .25), (edge - f.z) * .8, 1.15)


def drizzled(f, d, level):
    """One continuous zigzag of sauce, seen from above, resting on the ice cream."""
    path = []
    for i, y in enumerate(np.linspace(-15, 15, 8)):
        half = np.sqrt(max(4, 18 ** 2 - y * y))
        s = 1 if i % 2 else -1
        path += [(s * half * .93, y - .7), (s * half * .93, y + .7)]
    c, s = np.cos(.5), np.sin(.5)
    pts = [(x * c - y * s, x * s + y * c) for x, y in spline(path, 5)]
    away = np.full_like(f.z, 99)
    for (x, y), (u, v) in zip(pts, pts[1:]):
        dx, dy = u - x, v - y
        t = np.clip(((f.x - x) * dx + (f.y - y) * dy) / (dx * dx + dy * dy + 1e-9), 0, 1)
        away = np.minimum(away, np.hypot(f.x - x - t * dx, f.y - y - t * dy))
    tube = np.sqrt(np.maximum(away, 0) ** 2 + np.minimum(d + .1, 6) ** 2) - .98
    return smax(tube, level - f.z, .7)


# ---------------------------------------------------------------- toppings
def toppers():
    """Each stands on the origin. Placement happens in the app."""
    out = {}
    f = Field((-9, -9, -5), (9, 9, 15), .17)
    d = ball(f, (0, 0, 2.6), 4.7)
    d = smax(d, -(np.hypot(f.r, f.z - 8.4) - 1.75), 1.5)
    out["cherry"] = f, d - .06 * np.cos(f.a), 3600
    f = Field((-4, -4, 4), (8, 4, 18), .15)
    out["cherry-stem"] = f, rope(f, spline([(0, 0, 5.4, .78), (.3, 0, 9, .72), (1.7, 0, 12.6, .74), (4.1, 0, 15.2, 1.02)])), 900

    f = Field((-9, -9, -4), (9, 9, 17), .18)
    side = lambda t: 8.1 * t ** .56 * (1 - t ** 5) ** .5
    t = np.clip((f.z + 2.6) / 13.2, 0, 1)
    berry = np.maximum((f.r - side(t)) * .8, np.maximum(f.z - 10.6, -2.6 - f.z))
    seeds, dents = np.full_like(f.z, 9), np.full_like(f.z, 9)
    for row, z in enumerate((.4, 2.7, 5, 7.2)):
        n = (6, 8, 9, 9)[row]
        r = side((z + 2.6) / 13.2)
        for i in range(n):
            a = TAU * (i + .5 * (row % 2)) / n
            seeds = np.minimum(seeds, ellipsoid(f.x - r * np.cos(a), f.y - r * np.sin(a), f.z - z, (.5, .5, .72)))
            dents = np.minimum(dents, ellipsoid(f.x - r * np.cos(a), f.y - r * np.sin(a), f.z - z, (.95, .95, 1.2)))
    out["strawberry"] = f, smax(berry, -dents, .5), 6500
    out["strawberry-seeds"] = f, seeds, 3500
    star = np.cos(6 * f.a) * .5 + .5
    crown = np.maximum(f.r - 2.2 - 4.3 * star ** .8, np.abs(f.z - 10.1 + .06 * f.r ** 1.6) - .72) * .8
    out["strawberry-leaf"] = f, smin(crown, rope(f, [(0, 0, 10, 1), (.5, 0, 13.4, .85)]), .8), 2600

    f = Field((-4, -4, -9), (4, 4, 24), .16)
    tube = np.maximum(f.r - 2.9, np.abs(f.z - 7.5) - 15.5)
    tube = smax(tube, -np.maximum(f.r - 1.35, 20 - f.z), .25)
    lap = np.cos(f.a - TAU * f.z / 8.4)
    out["wafer"] = f, smax(tube, .22 * np.ones_like(tube) + tube - .22 * step(-.2, .2, lap), .1), 3200
    band = np.abs((f.a - TAU * f.z / 8.4 + np.pi) % TAU - np.pi) - .62
    wrap = smax(np.maximum(f.r - 3.2, 2.45 - f.r), band * 2.2, .35)
    out["wafer-stripe"] = f, np.maximum(wrap, np.abs(f.z - 7.5) - 15.1), 4200

    f = Field((-5, -5, -9), (5, 5, 20), .17)
    sheet = f.r - 3.1 - .55 * np.cos(3 * f.a + .25 * f.z) - .42 * np.cos(9 * f.a - .2 * f.z)
    bark = sheet + .55 * noise(f.x * .5, f.y * .5, f.z * .16, 3) + .28 * noise(f.x * 1.3, f.y * 1.3, f.z * .3, 4)
    ends = np.abs(f.z - 5.2) - 13.2 - .9 * noise(f.x * .6, f.y * .6, f.z * 0, 8)
    out["flake"] = f, smax(bark * .75, ends * .8, .5), 6000

    f = Field((-10.5, -5, -11), (10.5, 5, 11), .19)
    rad, ang = np.hypot(f.x, f.z), np.arctan2(f.z, f.x)
    side = np.abs(f.y)
    biscuit = smax(rad - 8.6 - .22 * np.cos(36 * ang), np.maximum(side - 3.5, 1.05 - side), .55)
    ring = np.maximum(np.abs(rad - 6.7) - .3, 3.05 - side)
    spokes = np.maximum(np.abs(np.sin(6 * ang)) * rad / 6 - .32, np.maximum(rad - 5.4, np.maximum(2 - rad, 3.05 - side)))
    out["cookie"] = f, smax(biscuit, -np.minimum(ring, spokes), .3), 9000
    out["cookie-cream"] = f, smax(rad - 8 - .18 * noise(f.x * .5, f.y * .5, f.z * .5, 2), side - 1.45, .5), 2400

    f = Field((-9, -9, -3), (9, 9, 13), .19)
    p = dome(f.z + 1.5, 8, 13, 1.3, .8)
    fold = lobes(7 * (f.a - .12 * f.z), .03)
    whip = (f.r - p * (1 - .22 * (1 - fold))) / 1.35
    whip = np.maximum(whip, np.maximum(-1.5 - f.z, f.z - 11.3))
    out["whip"] = f, smin(whip, rope(f, [(0, 0, 7, 2), (.3, 0, 11.5, .95)]), 1), 6500
    return out


# ---------------------------------------------------------------- meshing
def mesh(name, f, d, faces, smooth=2):
    grid = openvdb.FloatGrid(background=3 * f.pitch)
    grid.copyFromArray(np.clip(d, -3 * f.pitch, 3 * f.pitch).astype(np.float32))
    points, quads = grid.convertToQuads(isovalue=0)
    points = points * f.pitch + f.lo
    me = bpy.data.meshes.new(name)
    me.from_pydata(points.tolist(), [], quads[:, ::-1].tolist())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)

    bm = bmesh.new()
    bm.from_mesh(me)
    # Discard specks that the noise cut loose, then relax voxel stairs.
    islands, seen = [], set()
    for v in bm.verts:
        if v in seen:
            continue
        stack, part = [v], []
        seen.add(v)
        while stack:
            q = stack.pop()
            part.append(q)
            for e in q.link_edges:
                o = e.other_vert(q)
                if o not in seen:
                    seen.add(o)
                    stack.append(o)
        islands.append(part)
    big = max(map(len, islands))
    keep = "seeds" in name or "stripe" in name or name in ("cookie", "fold")
    drop = [v for part in islands if len(part) < (40 if keep else big * .5) for v in part]
    bmesh.ops.delete(bm, geom=drop, context="VERTS")
    floor = min(v.co.z for v in bm.verts)
    for _ in range(smooth):
        bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if v.co.z > floor + .1], factor=.4, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    if bm.calc_volume(signed=True) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()

    if len(me.polygons) > faces:
        mod = ob.modifiers.new("reduce", "DECIMATE")
        mod.ratio = faces / len(me.polygons)
        deps = bpy.context.evaluated_depsgraph_get()
        out = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
        ob.modifiers.clear()
        ob.data = out
    # Merging slivers can pinch the surface into an edge that four faces
    # share. Merge less where that happens.
    if not any(clean(name, ob, dist) for dist in (.012, .008, .005, .003)):
        raise SystemExit(f"{name} is not a closed solid")
    return ob


def clean(name, ob, dist):
    """Snap to the file's precision and make sure the result is still closed."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for v in bm.verts:
        v.co = [round(c / QUANT) * QUANT for c in v.co]
    bmesh.ops.dissolve_degenerate(bm, dist=dist, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for v in bm.verts:
        v.co = [round(c / QUANT) * QUANT for c in v.co]
    open_edges = sum(len(e.link_faces) != 2 for e in bm.edges)
    twins = len(bm.verts) - len({tuple(round(c / QUANT) for c in v.co) for v in bm.verts})
    volume = bm.calc_volume(signed=True)
    # A vertex below all its neighbours starts a layer in mid-air.
    floor = min(v.co.z for v in bm.verts)
    hang = [v.co.z for v in bm.verts if v.co.z > floor + .3 and all(e.other_vert(v).co.z > v.co.z for e in v.link_edges)]
    v = np.array([v.co for v in bm.verts])
    print(f"  {name:18} {len(bm.faces):6} faces  open {open_edges}  doubled {twins}  vol {volume:8.1f}"
          f"  r {np.hypot(v[:, 0], v[:, 1]).max():5.2f}  z {v[:, 2].min():6.2f}..{v[:, 2].max():5.2f}  hanging {len(hang)}")
    closed = not open_edges and not twins and volume > 0
    if closed:
        bm.to_mesh(ob.data)
        ob.data.update()
    bm.free()
    return closed


def write(path, objects):
    """JSON directory, then int16 positions and uint16 faces for each part."""
    head, blob = [], b""
    for name, ob in objects.items():
        v = np.array([v.co for v in ob.data.vertices])
        t = np.array([p.vertices for p in ob.data.polygons])
        assert len(v) < 65536 and np.abs(v).max() / QUANT < 32767
        head.append({"name": name, "vertices": len(v), "faces": len(t)})
        blob += np.rint(v / QUANT).astype("<i2").tobytes() + t.astype("<u2").tobytes()
    text = json.dumps({"scale": QUANT, "parts": head}, separators=(",", ":")).encode()
    text += b" " * (-(len(text) + 4) % 4)
    path.write_bytes(struct.pack("<I", len(text)) + text + blob)
    print(f"  -> {path} {path.stat().st_size / 1024:.0f} KB")


def main():
    args = sys.argv[sys.argv.index("--") + 1:]
    folder, names = Path(args[0]), args[1:] or [*SHAPES, "toppers"]
    folder.mkdir(parents=True, exist_ok=True)
    for name in names:
        print(name)
        for ob in list(bpy.data.objects):
            bpy.data.objects.remove(ob)
        if name == "toppers":
            write(folder / "toppers.bin", {k: mesh(k, *v, smooth=1) for k, v in toppers().items()})
            continue
        make, height, (level, run) = SHAPES[name]
        wide, low = (33, HEM - 1.05) if name.endswith("over") else (27, -1.05)
        f = Field((-wide, -wide, low), (wide, wide, height), .3)
        parts, extra = make(f)
        whole = np.minimum.reduce(list(parts.values()))
        solids = {k: mesh(k, f, d, (30000 if name.endswith("over") else 24000) if k == "crown" else 17000) for k, d in parts.items()}
        solids["dip"] = mesh("dip", f, dipped(f, extra.get("dip", whole), level, run, 4), 15000)
        solids["drizzle"] = mesh("drizzle", f, drizzled(f, extra.get("skin", whole), max(NECK + 2, level - 9)), 9000)
        if "fold" in extra:
            # Raise every other fold just enough to give it the second flavour.
            stripe = smax(smax(whole - .16, -(whole + 1.3), .1), .13 - extra["fold"], .1)
            solids["fold"] = mesh("fold", f, np.maximum(stripe, .8 - f.z), 17000)
        write(folder / f"{name}.bin", solids)


main()
