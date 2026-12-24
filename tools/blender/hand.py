"""Prepare the scale-check hand from the downloaded model.

Run from the project root:

  Blender -b --factory-startup -P tools/blender/hand.py -- <source.glb> public/models/hand.glb

Source: "Human Left hand 3d model free" by iGauravRajput, CC BY 4.0
https://sketchfab.com/3d-models/human-left-hand-3d-model-free-429c60007456450c82df9b3481a79b93

Changes: scaled to an average adult hand, laid palm up and level, smoothed until
the veins and wrinkles are gone, and stripped of its skin texture.

Output axes match the clicker models, not glTF's usual Y-up: millimetres, palm
facing +Z, fingers towards +Y, origin on the skin in the middle of the palm.
"""
import sys
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

HAND_LENGTH = 180.0  # mm, wrist crease to middle fingertip
SMOOTH = 14

source, out = (Path(p).resolve() for p in sys.argv[sys.argv.index("--") + 1:])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(source))
hand = next(o for o in bpy.data.objects if o.type == "MESH")
mesh = hand.data
mesh.transform(hand.matrix_world)
for o in list(bpy.data.objects):
    if o != hand:
        bpy.data.objects.remove(o)
hand.parent = None
hand.matrix_world = Matrix()

# ---------------------------------------------------------------- simplify
# Texture seams split the surface, so weld them before smoothing across.
bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
for _ in range(SMOOTH):
    bmesh.ops.smooth_vert(bm, verts=[v for v in bm.verts if not v.is_boundary], factor=.5,
                          use_axis_x=True, use_axis_y=True, use_axis_z=True)
bm.to_mesh(mesh)
bm.free()
mesh.materials.clear()
while mesh.uv_layers:
    mesh.uv_layers.remove(mesh.uv_layers[0])
while mesh.color_attributes:
    mesh.color_attributes.remove(mesh.color_attributes[0])
if mesh.has_custom_normals:
    bpy.context.view_layer.objects.active = hand
    bpy.ops.mesh.customdata_custom_splitnormals_clear()
mesh.shade_smooth()

# ---------------------------------------------------------------- pose
# The import stands on its forearm, 1 unit tall, with the palm towards +Y.
co = np.array([v.co for v in mesh.vertices])
no = np.array([v.normal for v in mesh.vertices])
palm = (co[:, 0] > -.2) & (co[:, 0] < .09) & (co[:, 2] > .36) & (co[:, 2] < .64) & (no[:, 1] > .5)
centre = co[palm].mean(axis=0)
up = Vector(np.linalg.svd(co[palm] - centre)[2][2])
if up.y < 0:
    up.negate()
tip = Vector(co[co[:, 2].argmax()])
crease = (co[:, 2] > .29) & (co[:, 2] < .33) & (no[:, 1] > .5)
wrist = Vector(co[crease].mean(axis=0))
along = tip - wrist
scale = HAND_LENGTH / along.length
y = (along - up * along.dot(up)).normalized()
x = y.cross(up)
turn = Matrix((x, y, up)).to_4x4()
mesh.transform(Matrix.Scale(scale, 4) @ turn @ Matrix.Translation(-Vector(centre)))
co = np.array([v.co for v in mesh.vertices])
no = np.array([v.normal for v in mesh.vertices])
near = (np.hypot(co[:, 0], co[:, 1]) < 6) & (no[:, 2] > .5)
mesh.transform(Matrix.Translation((0, 0, -co[near][:, 2].mean())))

out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_yup=False, export_animations=False)
co = np.array([v.co for v in mesh.vertices])
print("HAND", co.min(axis=0).round(1), co.max(axis=0).round(1), "scale", round(scale, 1), "bytes", out.stat().st_size)
