"""Model and bake the drink starters' porcelain in Blender 4.5+.

  blender -b --factory-startup -P tools/blender/ceramics.py -- lib/ceramics.json /tmp/Ceramics.blend
  blender -b edited.blend -P tools/blender/ceramics.py -- lib/ceramics.json

A millimetre is one Blender unit. In the supplied Cafe Cups.blend, the
assembled examples are snapshots. Edit the source objects in scene 02
in Edit Mode, retaining their names. Wheel profiles must rise from Z=0
without doubling back. Leave the grip roots centred at Z=0 and Z=18.
The editor fits the feet and attachment points to the switch bore.

After rebaking the edited file, regenerate the two sets of thumbnails:
  ONLY=latte/,cocoa/ GALLERY=latte,cocoa node tools/option-pictures/render.mjs
Open the displayed localhost URL and wait for "done".
"""
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils.geometry import interpolate_bezier

TAU = 2 * math.pi
# Height above the minimum MX stack, maximum foot taper, then the meridian
# (fraction of height, radial displacement from the cylindrical blank in mm).
PROFILES = {
    "Teacup": (0, 6.4, [(0,-1.9),(.06,-1.86),(.10,-1.68),(.15,-1.86),(.29,-1.12),
                        (.53,.48),(.76,1.28),(.87,1.66),(.95,2.47),(1,2.62)]),
    "Classic": (5, 2.5, [(0,-1.35),(.065,-1.1),(.12,-1.24),(.22,-.35),(.36,.14),
                          (.76,.25),(.9,.32),(.96,.76),(1,.78)]),
    "Round": (1, 5.8, [(0,-1.9),(.09,-1.75),(.14,-1.84),(.26,.06),(.42,2.55),
                         (.61,3.53),(.74,3.18),(.90,1.05),(.96,.82),(1,1.02)]),
    "Tall": (15, 3.6, [(0,-1.18),(.054,-.8),(.098,-1.36),(.28,-1.82),(.54,-.92),
                        (.87,1.28),(.95,1.62),(1,1.95)]),
    "Ribbed": (4, 4.7, [(0,-1.85),(.08,-1.61),(.13,-1.68),(.25,-.43),(.42,.55),
                          (.75,.73),(.86,.54),(.945,1.14),(1,1.23)]),
    "Diner": (8, 2.8, [(0,-1.33),(.065,-.28),(.11,-.32),(.19,.72),(.34,1.48),
                         (.66,.34),(.82,.13),(.89,.74),(.945,1.85),(1,1.93)]),
    "Petal": (0, 5, [(0,-1.86),(.09,-1.55),(.2,-.42),(.45,.5),(.72,.33),(.94,0),(1,.12)]),
    "Orb": (1, 4, [(0,-1.9),(.09,-1.75),(.17,-.44),(.33,2.85),(.53,4.65),
                     (.69,4.12),(.88,1.53),(.95,.54),(1,.66)]),
}

# Rings along each grip, from the bottom join to the top join.
# x, z, tangent angle in degrees, half-depth in the bend, half-width across it.
# Farther-apart rings pull the clay out into a smooth taper. Tight pairs form
# thumb rests, rolled corners and fillets where the clay meets the mug.
LOW = [(-1.05,0,0,3.5,4.62),(-.24,0,0,3.42,4.54),(.64,0,0,2.75,3.73)]
HIGH = [(.67,18,180,3.17,4.36),(-.18,18,180,3.9,5.14),(-1.05,18,180,4,5.2)]
GRIPS = {
    "Loop": [(2.2,.04,3,2.13,2.87),(5.8,.6,16,2.06,2.67),(10.2,2.62,38,2.23,2.92),
             (14.18,7.1,63,2.42,3.15),(15.35,12.76,96,2.62,3.4),(13.75,17.47,127,2.78,3.55),
             (10.5,19.74,160,2.74,3.61),(6.7,19.86,194,2.56,3.46),(3.22,18.33,198,2.47,3.41)],
    "Pull": [(2,.16,8,2.47,3.24),(5.65,1.86,32,2.23,2.92),(11.12,5.91,38,2.22,2.94),
             (15.76,10.12,55,2.49,3.03),(17.06,14.91,97,2.91,3.46),(15.38,18.37,138,2.98,3.81),
             (11.25,20.1,176,2.64,4.14),(6.88,19.27,199,2.45,4.48),(2.88,18.17,190,2.63,4.16)],
    "Square": [(2.6,0,1,2.23,3.51),(8,.28,5,2,3.27),(11.28,.9,15,2,3.12),
               (13.16,2.2,50,2.04,3.08),(13.86,4.73,82,2.07,3.12),(14.7,12.74,85,2.21,3.19),
               (14.37,15.99,108,2.34,3.3),(12.92,17.72,149,2.35,3.49),(10.81,18.14,178,2.33,3.61),
               (6.67,18.14,181,2.36,3.7),(2.66,18.02,181,2.54,3.97)],
    "Ring": [(2.52,-.03,-1,2.3,2.53),(5.88,-.1,0,2.23,2.45),(10.9,1.17,30,2.34,2.59),
             (14.58,4.8,61,2.44,2.65),(15.59,9.25,90,2.47,2.68),(14.13,14.21,123,2.48,2.69),
             (10.27,17.49,154,2.54,2.77),(5.77,18.28,182,2.55,2.84),(2.36,18.13,184,2.61,3.26)],
    "Ribbon": [(2.11,-.2,-7,2.04,3.07),(4.08,-.62,-4,1.88,2.82),(6.69,-.39,19,1.85,2.7),
               (8.73,1.45,56,1.88,2.67),(9.82,4.55,65,1.97,2.76),(11.61,7,36,2.07,2.94),
               (15.19,9.33,44,2.25,3.15),(16.93,12.57,81,2.4,3.48),(16.53,16.48,117,2.58,3.67),
               (13.29,19.96,151,2.49,4.11),(9.58,20.51,192,2.08,4.57),(6.2,18.97,211,1.88,4.72),
               (3.31,17.8,188,2.32,4.57)],
}
# Beads are continuous rather than loose spheres threaded through each other.
GRIPS["Pearls"] = []
for j in range(41):
    t = j / 40
    a = math.pi * t
    radius = 2.67 - .68 * math.cos(20 * a)
    GRIPS["Pearls"].append((1.1 + 13.5 * math.sin(a), 9 - 9 * math.cos(a),
                            math.degrees(math.atan2(9 * math.sin(a), 13.5 * math.cos(a))), radius, radius * 1.12))


def make_profile(name, rise, depth, points, coll, index):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = 24
    line = curve.splines.new('BEZIER')
    line.bezier_points.add(len(points)-1)
    h = 25.3 + rise
    for pt, (t, dr) in zip(line.bezier_points, points):
        pt.co = (22 + dr, 0, h*t)
        pt.handle_left_type = pt.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new(name, curve)
    coll.objects.link(obj)
    obj.location = (68*(index%4), 0, 60*(index//4))
    obj['rise'], obj['depth'] = rise, depth
    spin = obj.modifiers.new("Turn on the wheel", 'SCREW')
    spin.axis = 'Z'
    spin.steps = spin.render_steps = 160
    spin.use_smooth_shade = True
    spin.use_normal_flip = True


def make_grip(name, rows, coll, index):
    sides = 12
    verts, faces = [], []
    section = LOW + rows + HIGH
    for i, (x,z,degrees,r,width) in enumerate(section):
        tilt = math.radians(degrees)
        for j in range(sides):
            angle = TAU * j / sides
            power = .58 if name == 'Square' else .84 if name in ('Ribbon','Pull') else 1
            def signed(q):
                return math.copysign(abs(q)**power, q)
            d = r * signed(math.sin(angle))
            verts.append((x - d*math.sin(tilt), width*signed(math.cos(angle)), z + d*math.cos(tilt)))
            a, b = i*sides + j, i*sides + (j+1)%sides
            if i:
                faces.append((a-sides,b-sides,b,a))
    faces += [tuple(reversed(range(sides))), tuple(range(len(verts)-sides,len(verts)))]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    coll.objects.link(obj)
    obj.location = (36*index, 0, -46)
    for f in mesh.polygons:
        f.use_smooth = True
    sub = obj.modifiers.new("Porcelain", 'SUBSURF')
    sub.levels = sub.render_levels = 2


def bake_profile(obj):
    pts = obj.data.splines[0].bezier_points
    positions = np.array([tuple(p) for a,b in zip(pts, list(pts)[1:])
                          for p in interpolate_bezier(a.co,a.handle_right,b.handle_left,b.co,41)[:-1]] + [tuple(pts[-1].co)])
    heights = positions[:,2]
    assert np.all(np.diff(heights) > 0), obj.name + " needs an upright profile"
    radii = np.interp(np.linspace(0, heights[-1], 129), heights, positions[:,0])
    return dict(rise=obj['rise'], depth=obj['depth'], relief=np.round(radii-22,4).tolist())


def bake_grip(obj):
    evaluated = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh = evaluated.to_mesh()
    mesh.calc_loop_triangles()
    xyz = [round(v*1000) for vert in mesh.vertices for v in vert.co]
    triangles = [i for tri in mesh.loop_triangles for i in tri.vertices]
    evaluated.to_mesh_clear()
    return dict(xyz=xyz, triangles=triangles)


def main():
    target,*blend = sys.argv[sys.argv.index('--')+1:]
    if not bpy.data.filepath:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.context.scene.unit_settings.system = 'METRIC'
        bpy.context.scene.unit_settings.scale_length = .001
        for title, designs, build in [('Wheel profiles', PROFILES, make_profile), ('Handle cages', GRIPS, make_grip)]:
            coll = bpy.data.collections.new(title)
            bpy.context.scene.collection.children.link(coll)
            for i, (name, design) in enumerate(designs.items()):
                if build == make_profile:
                    build(name, *design, coll, i)
                else:
                    build(name, design, coll, i)
    # A presentation scene may be active in a saved file. Evaluate the
    # subdivision modifiers in the scene containing the original cages.
    source = next(scene for scene in bpy.data.scenes
                  if all(name in scene.objects for name in (*PROFILES, *GRIPS)))
    bpy.context.window.scene = source
    bpy.context.view_layer.update()
    models = dict(cups={name:bake_profile(bpy.data.objects[name]) for name in PROFILES},
                  handles={name:bake_grip(bpy.data.objects[name]) for name in GRIPS})
    Path(target).write_text(json.dumps(models, separators=(',',':')) + '\n')
    if blend:
        bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend[0]).resolve()))


main()
