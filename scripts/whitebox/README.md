# Offline whitebox export

Use Python 3 and Blender 5.2.2. The driver opens scene files read-only in background mode with factory settings, automatic scripts disabled and one render thread per process. It reads only the JSON metadata and the Blender scene from each clip. Supply a Blender executable on the command line or use `blender` on PATH.

Each input clip contains `meta.json`, `solution/scene.blend` and `solution/caption_v3.json`. Metadata supplies title, dimensions, FPS, frame count and source start in seconds. The caption file contains `caption_v3.shots` with clip-relative `start_time` and optional `description`. Use either or both roots.

- The film root contains `tasks/CASE_NN/`.
- The second root contains `tasks/FLOVA_NN/` and optionally `full_longform/*_segments/SEG_NN/`. Each segment also needs `case_id`, `seg_id` and `global_start_s` in its metadata.

```sh
python3 scripts/whitebox/export.py --film "$FILM" --flova "$FLOVA" --output "$OUT" --workers 2
```

Use a separate output directory. The exporter prioritizes previews and first segments. Use `--resume` to skip existing outputs from a run with the same inputs and options. Use `--assemble-only` to validate baked clips and rebuild combined programs and the index. Batch logs are in `logs/`.

- `programs/` contains the standalone preview clips. `full/` contains the first segment of each long program. Their source offsets can differ.
- `segments/wb-flova-NN/SEG_NN.json` contains one local timeline per segment.
- `longform/` contains absolute timelines measured from the first source frame. Each shot is a separate scene. Starts are inclusive, ends exclusive.
- `index.json` lists file names, durations, shot and object counts, gzip size estimates and projection exceptions.

## Sampling and limitations

The exporter rounds caption cuts to the nearest frame and adds camera marker cuts. It samples each shot's first and last frames and every fourth frame by default. Lower `--step` for faster motion or visibility changes. A dissolve uses the dominant scene strip at the shot midpoint. The exporter does not reproduce compositing, text overlays, lighting or arbitrary geometry instances.

The coordinate conversion is `(x, y, z) → (x, z, −y)` in meters. The camera gate determines the vertical FOV and the up vector preserves roll. For shifted gates the fallback aims at the gate center. Extra fields `axis` and `gateOffset` retain optical direction and center offsets in units of gate height. Orthographic shots include `originalPosition` and `orthoHeight` in meters alongside a distant perspective approximation.

The exporter fits centered primitives to evaluated meshes, splitting contiguous vertex blocks with disjoint edges. It samples shape keys, object transforms, beveled curves and render visibility. Invalid vertex blocks are omitted. Thin or hollow surfaces, occlusions, shear and small details may differ from the source. Screen area determines priority when reducing geometry to meet the approximate gzip budgets set by `--preview-kb` and `--segment-kb`. Outputs are plain compact JSON.

## Checks

```sh
python3 -m unittest discover -s scripts/whitebox
blender -b --factory-startup --disable-autoexec -t 1 --python-exit-code 1 \
  -P scripts/whitebox/check_projection.py -- "$FILM/tasks/CASE_01" "$OUT/programs/wb-case-01.json"
```

The projection check needs a clip with an active master camera and at least one unshifted perspective shot. It checks cut frames and compares projected points against Blender's camera coordinates.

## Open a Studio v1 program in Blender

Run in a fresh background process. The destination must be a new `.blend` file. The optional second command reopens it and checks the camera gates, timeline cuts, visibility and mesh transforms against the JSON.

```sh
blender -b --factory-startup --disable-autoexec --python-exit-code 1 \
  -P scripts/whitebox/import_program.py -- program.json studio.blend
blender -b --factory-startup --disable-autoexec --python-exit-code 1 \
  -P scripts/whitebox/check_import.py -- program.json studio.blend
```

The importer creates one collection per scene, one camera per shot with a bound timeline marker, and individually editable meshes. Time zero maps to frame 1. Transform and lens keys use linear interpolation on the nearest frame. People are simple unrigged mannequins. Projection type must remain fixed within each shot. Both Studio optical targets and raw bake `axis` / `originalPosition` are supported, with `gateOffset` measured in gate heights. The JSON is read only as data. Tested in Blender 5.2.2 using APIs shared with Blender 4.x.
