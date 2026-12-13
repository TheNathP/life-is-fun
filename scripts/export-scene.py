from itertools import chain
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy


scene = bpy.context.scene
if scene.camera is None:
    raise RuntimeError("La scène Blender doit avoir une caméra active.")

# A zero-scale parent prevents glTF from recovering its children's local transforms.
parents = [obj for obj in scene.objects if obj.children]
middle_frame = (scene.frame_start + scene.frame_end) // 2
frames = chain((middle_frame,), range(scene.frame_start, scene.frame_end + 1))
for frame in frames:
    scene.frame_set(frame)
    if all(0.0 not in parent.matrix_world.to_scale() for parent in parents):
        break
else:
    raise RuntimeError("Aucune image ne permet d’exporter les objets parents à une échelle non nulle.")

destination = Path(__file__).resolve().parents[1] / "public" / "Final.glb"
with TemporaryDirectory(dir=destination.parent) as directory:
    export_path = Path(directory) / destination.name
    result = bpy.ops.export_scene.gltf(
        filepath=str(export_path),
        export_format="GLB",
        use_active_scene=True,
        export_cameras=True,
        export_lights=True,
        export_current_frame=True,
        export_frame_range=True,
        export_animation_mode="ACTIONS",
    )
    if result != {"FINISHED"}:
        raise RuntimeError("L’export glTF a échoué.")
    export_path.replace(destination)
