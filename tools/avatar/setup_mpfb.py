# One-time MPFB setup, run headless:
#   blender --background --python setup_mpfb.py -- <download dir>
# Loads asset packs, installs the TalkingHead add-on, saves the "talkinghead" custom rig + weights to the MPFB library.
# <download dir>/mh: MakeHuman packs (makehumancommunity.org, CC0)
# <download dir>/th: TalkingHead's blender/MPFB files (github.com/met4citizen/TalkingHead)
import bpy, os, sys, json, shutil, addon_utils

DL = sys.argv[sys.argv.index("--") + 1]
PACKS = ["makehuman_system_assets_cc0.zip", "faceunits01.zip", "visemes02.zip", "skins01_cc0.zip"]

from bl_ext.blender_org.mpfb.services import LocationService, ObjectService, RigService, AssetService
from bl_ext.blender_org.mpfb.services.humanservice import HumanService
from bl_ext.blender_org.mpfb.entities.rig import Rig

for p in PACKS:
    print("PACK", p, bpy.ops.mpfb.load_pack(filepath=os.path.join(DL, "mh", p)))

# TalkingHead add-on (legacy add-on; module names can't contain '-')
addons = bpy.utils.user_resource('SCRIPTS', path="addons", create=True)
shutil.copy(os.path.join(DL, "th", "talkinghead-addon.py"), os.path.join(addons, "talkinghead_addon.py"))
addon_utils.enable("talkinghead_addon", default_set=True, persistent=True)
print("ADDON", addon_utils.check("talkinghead_addon"))

# Dummy human -> load TalkingHead rig + weights -> save to library as custom rig "talkinghead"
basemesh = HumanService.create_human()
rig = Rig.from_json_file_and_basemesh(os.path.join(DL, "th", "talkinghead.mpfbskel"), basemesh)
arm = rig.create_armature_and_fit_to_basemesh(for_developer=True)
basemesh.parent = arm
RigService.load_weights(arm, basemesh, os.path.join(DL, "th", "talkinghead.mhw"), all=True)

bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode='OBJECT')
saved = Rig.from_given_armature_context(arm, operator=None, is_subrig=False, rigify_ui=False)
saved.rig_header["identifying_bones"] = ["LeftToe_End"]
rigs_dir = LocationService.get_user_data("rigs")
os.makedirs(rigs_dir, exist_ok=True)
with open(os.path.join(rigs_dir, "talkinghead.json"), "w") as f:
    json.dump(saved.rig_header, f, indent=4, sort_keys=True)
weights = RigService.get_weights([arm], basemesh, all_groups=False, all_masks=False)
with open(os.path.join(rigs_dir, "weights.talkinghead.json"), "w") as f:
    json.dump(weights, f, indent=4, sort_keys=True)
AssetService.invalidate_custom_rig_cache()
print("RIGS", [r["name"] for r in AssetService.get_custom_rigs()], rigs_dir)
bpy.ops.wm.save_userpref()
