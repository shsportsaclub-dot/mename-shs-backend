"""Local-only Blender audit of team FBX sources. No assets are exported."""
from pathlib import Path
import hashlib
import json
import re
import sys
import bpy

def bones_normalized(rig):
    return {re.sub(r'^mixamorig\d*', '', re.sub(r'[^A-Za-z0-9]', '', b.name).lower()) for b in rig.data.bones}

def audit(source: Path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(source.resolve()), use_image_search=False,
                             use_custom_normals=False, use_anim=True)
    rigs = [x for x in bpy.data.objects if x.type == "ARMATURE"]
    rig = max(rigs, key=lambda x: len(x.data.bones), default=None)
    expected = {"hips", "head", "leftarm", "rightarm", "leftforearm", "rightforearm",
                "lefthand", "righthand", "leftupleg", "rightupleg", "leftfoot", "rightfoot"}
    actions = []
    for act in bpy.data.actions:
        channels = list(act.fcurves)
        animated_bone_channels = 0
        for curve in channels:
            if not curve.data_path.startswith('pose.bones['):
                continue
            values = [k.co[1] for k in curve.keyframe_points]
            if len(values) >= 2 and max(values)-min(values) > 1e-5:
                animated_bone_channels += 1
        if not animated_bone_channels:
            continue
        start, end = map(float, act.frame_range)
        actions.append({"frames": round(end-start, 2), "fps": bpy.context.scene.render.fps,
                        "changing_bone_channels": animated_bone_channels})
    return {"file": source.name, "size_bytes":source.stat().st_size,
            "sha256": hashlib.file_digest(source.open("rb"), "sha256").hexdigest(),
            "bones": len(rig.data.bones) if rig else 0, "meshes":sum(x.type=="MESH" for x in bpy.data.objects),
            "missing_joint_aliases": sorted(expected - (bones_normalized(rig) if rig else set())),
            "actions": actions}

def main():
    args = sys.argv[sys.argv.index("--")+1:]
    source_dir, output = map(Path, args)
    manifest = json.loads(Path(__file__).with_name("catalog.json").read_text(encoding="utf-8"))
    names = [row["file"] for row in manifest["assets"]]
    if len(names) != len(set(names)) or any(Path(n).name != n or not n.lower().endswith(".fbx") for n in names):
        raise SystemExit("Invalid manifest filenames")
    sources = [source_dir / n for n in names]
    missing = [p.name for p in sources if not p.is_file()]
    if missing:
        raise SystemExit("Missing authorized exports: " + ", ".join(missing))
    if not sources:
        raise SystemExit("No local FBX files found")
    failed = 0
    with output.open("w", encoding="utf-8") as dest:
        for source in sources:
            try:
                result = audit(source)
            except Exception as exc:
                result = {"file": source.name, "error": f"{type(exc).__name__}: {exc}"}
            if "error" in result or not result.get("bones") or result.get("missing_joint_aliases"):
                failed += 1
            print(json.dumps(result), file=dest, flush=True)
    if failed:
        raise SystemExit(f"{failed} FBX imports failed audit")

if __name__ == '__main__':
    main()
