# Build a TalkingHead-ready GLB with MPFB, headless:
#   blender --background --python build_avatar.py -- config.json
# Follows TalkingHead's blender/MPFB/MPFB.md: custom "talkinghead" rig, export copy with
# meta visemes + ARKit faceunits, Armature root, fixed bone axes, alpha-clip hair, GLB without animation.
import bpy, sys, os, json, math
from mathutils import Vector

from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.services import ObjectService, TargetService, ExportService, FaceService

CFG = sys.argv[sys.argv.index("--") + 1]
cfg = json.load(open(CFG, encoding="utf-8-sig"))
for k in ("out", "preview"):  # paths are relative to the config file
    cfg[k] = os.path.join(os.path.dirname(os.path.abspath(CFG)), cfg[k])
OUT = cfg["out"]
os.makedirs(os.path.dirname(OUT), exist_ok=True)

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)

# ---- character ----
info = HumanService._create_default_human_info_dict()
info["alternative_materials"] = {}
info["phenotype"].update({k: v for k, v in cfg["phenotype"].items() if k != "race"})
info["phenotype"]["race"] = cfg["phenotype"]["race"]
info["rig"] = "custom.talkinghead"
info["name"] = "Armature"
for part in ["eyes", "eyebrows", "eyelashes", "teeth", "tongue", "hair"]:
    info[part] = cfg[part]
info["clothes"] = cfg.get("clothes", [])
info["skin_mhmat"] = cfg["skin"]
info["skin_material_type"] = "GAMEENGINE"
info["eyes_material_type"] = "MAKESKIN"
info["clothes_material_type"] = "MAKESKIN"
info["targets"] = cfg.get("targets", [])
settings = HumanService.get_default_deserialization_settings()
settings.update({"subdiv_levels": 0, "material_instances": "NEVER"})
basemesh = HumanService.deserialize_from_dict(info, settings)

# ---- export copy (same steps as MPFB Operations > Export copy) ----
copy = ExportService.create_character_copy(basemesh, name_suffix="_export", place_in_collection=basemesh.users_collection[0])
new_basemesh = ObjectService.find_object_of_type_amongst_nearest_relatives(copy)
TargetService.bake_targets(new_basemesh)
FaceService.load_targets(new_basemesh, load_microsoft_visemes=False, load_meta_visemes=True, load_arkit_faceunits=True)
FaceService.interpolate_targets(new_basemesh)
ExportService.bake_modifiers_remove_helpers(new_basemesh, bake_masks=True, bake_subdiv=False, remove_helpers=True, also_proxy=True)
for m in list(new_basemesh.modifiers):
    if m.type == 'SUBSURF':
        new_basemesh.modifiers.remove(m)

# remove the design original, keep only the export copy
orig_rig = basemesh.parent
for o in [basemesh] + list(basemesh.children) + ([orig_rig] if orig_rig else []):
    if o and o.name in bpy.data.objects and o is not copy:
        bpy.data.objects.remove(o, do_unlink=True)

arm = copy if copy.type == 'ARMATURE' else copy.parent
arm.name = arm.data.name = "Armature"
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
bpy.ops.talkinghead.fix_bone_axes_a()
bpy.ops.object.mode_set(mode='OBJECT')
if cfg.get("eye_height"):  # TalkingHead frames the camera from eye height; match the app's default avatar
    eye_z = (arm.matrix_world @ arm.data.bones["LeftEye"].head_local).z
    arm.scale *= cfg["eye_height"] / eye_z
    bpy.context.view_layer.update()
for o in [arm] + list(arm.children_recursive):
    o.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

def tint(img, rgb):
    # multiply texture RGB in place and pack, so the GLB gets the tinted pixels
    import numpy as np
    px = np.empty(len(img.pixels), dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(-1, 4)
    px[:, :3] *= rgb
    img.pixels.foreach_set(px.ravel())
    img.pack()

# ---- materials: opaque body/clothes/eyes, alpha-clip for hair-like cards ----
HAIR = cfg["hair"].split(".")[0]  # hair objects are named after the asset (long01, ponytail01...)
CLIP = (HAIR, "eyebrow", "eyelash", "high-poly")
for o in arm.children_recursive:
    if o.type != 'MESH':
        continue
    for slot in o.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not bsdf:
            continue
        alpha_in = bsdf.inputs["Alpha"]
        link = alpha_in.links[0] if alpha_in.links else None
        if any(k in o.name.lower() for k in CLIP) and link:
            gt = nt.nodes.new("ShaderNodeMath")
            gt.operation = 'GREATER_THAN'
            gt.inputs[1].default_value = cfg.get("alpha_clip", 0.4)
            nt.links.new(link.from_socket, gt.inputs[0])
            nt.links.remove(link)
            nt.links.new(gt.outputs[0], alpha_in)
        elif link:
            nt.links.remove(link)
            alpha_in.default_value = 1.0
        if "high-poly" in o.name and cfg.get("eye_texture"):
            for n in nt.nodes:
                if n.type == 'TEX_IMAGE' and n.image:
                    n.image = bpy.data.images.load(os.path.join(os.path.dirname(bpy.path.abspath(n.image.filepath)), cfg["eye_texture"]))
        for key, part in (("hair_tint", HAIR), ("skin_tint", "body"), ("brow_tint", "eyebrow"), ("eye_tint", "high-poly")):
            if cfg.get(key) and part in o.name:
                for img in {n.image for n in nt.nodes if n.type == 'TEX_IMAGE' and n.image}:
                    tint(img, cfg[key])
        if "body" in o.name and not bsdf.inputs["Roughness"].links:
            bsdf.inputs["Roughness"].default_value = cfg.get("skin_roughness", 0.55)

for o in arm.children_recursive:
    if o.type == 'MESH':
        for s in o.material_slots:
            m = s.material
            imgs = [(n.image.name, os.path.exists(bpy.path.abspath(n.image.filepath))) for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image] if m and m.use_nodes else []
            print("MAT", o.name, m and m.name, imgs)

# ---- report shape keys ----
body = next(o for o in arm.children if o.type == 'MESH' and o.data.shape_keys and len(o.data.shape_keys.key_blocks) > 20)
keys = [k.name for k in body.data.shape_keys.key_blocks]
need = ["eyeBlinkLeft", "jawOpen", "mouthSmileLeft", "viseme_aa", "viseme_PP", "viseme_sil"]
print("SHAPEKEYS", len(keys), "missing:", [k for k in need if k not in keys])
print("BONES ok:", all(b in arm.data.bones for b in ["Hips", "Spine", "Neck", "Head", "LeftEye", "RightEye"]))
print("MESHES", [(o.name, len(o.data.vertices)) for o in arm.children_recursive if o.type == 'MESH'])

# ---- export ----
bpy.ops.object.select_all(action='DESELECT')
for o in [arm] + list(arm.children_recursive):
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_animations=False,
                          export_morph=True, export_morph_normal=False, export_apply=False)
print("GLB", OUT, os.path.getsize(OUT) // 1024, "KB")

# ---- preview render of the face ----
head = arm.pose.bones["Head"]
hp = arm.matrix_world @ head.head
scn = bpy.context.scene
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scn.collection.objects.link(cam)
cam.data.lens = 85
cam.location = hp + Vector((0, -1.1, 0.06))
cam.rotation_euler = (math.radians(90), 0, 0)
scn.camera = cam
for name, loc, e in [("key", (0.6, -1.0, 0.6), 90), ("fill", (-0.8, -0.8, 0.2), 35), ("rim", (0, 0.8, 0.5), 60)]:
    L = bpy.data.objects.new(name, bpy.data.lights.new(name, 'AREA'))
    L.data.energy = e
    L.data.size = 1.0
    L.location = hp + Vector(loc)
    L.rotation_euler = (hp - L.location).to_track_quat('-Z', 'Y').to_euler()
    scn.collection.objects.link(L)
scn.render.engine = 'BLENDER_EEVEE'
scn.render.resolution_x, scn.render.resolution_y = 700, 900
scn.render.filepath = cfg["preview"]
scn.world = bpy.data.worlds.new("w")
scn.world.use_nodes = True
scn.world.node_tree.nodes["Background"].inputs[0].default_value = (0.25, 0.2, 0.16, 1)
bpy.ops.render.render(write_still=True)
print("PREVIEW", cfg["preview"])




