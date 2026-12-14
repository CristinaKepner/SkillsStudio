# Local Walking motion source

`Walking.fbx` was supplied by the project owner from `input/Walking.fbx` for this feature. It contains the Mixamo-named `Beta_Surface` and `Beta_Joints` mannequin meshes, 65 distinct bone names and the 1.366667-second `mixamo.com` walking animation (53 channels, 42 samples on animated channels). Duplicate bone objects produced by the FBX loader serve the two meshes and are collapsed by name in the runtime rig. The empty `Take 001` clip is ignored.

The desktop app bundles the compact deterministic data in `../../src/assets/walking-rig.json`; it does not parse FBX or load textures while playing or exporting. Regenerate that file from the repository root with `node tools/extract-walking-rig.mjs`. The source SHA-256 and conversion settings are recorded in the JSON. No external download is required at runtime.

Positions are normalized to a 1.8 m mannequin. Root X/Z translation is removed, while vertical hip motion remains, so the user-authored movement path controls travel. All original finger/toe joints remain. The original FBX is retained here as the reproducible source, not as a separately licensed stock-library claim. This local asset does not grant rights to unrelated remote assets.

## Walking (short cycle)

`Walking-31f.fbx` is the additional owner-supplied `Walking.fbx`. Its SHA-256 is `92df1e4e45d6394798e8ff5d28f4a99642de83ba84fd5c186df96eeddc194daf`. The 65 source bones match the original walk rig. The second animation contains 32 samples across 31 intervals at 30 fps (1.033333 s). Its 53 channels include a moving pelvis. The original clip travels 1.845 m horizontally per cycle; stage playback preserves the vertical movement and leaves horizontal travel to the character path.

The original Walking clip remains available under `builtin.walking.v1`. The shorter clip is a separate library entry under `builtin.walking-31f.v1`. Regenerate the bundled short-cycle motion from the worktree root:

```sh
node tools/extract-walking-rig.mjs packages/previs/assets/walking/Walking-31f.fbx walking-31f
```

Chinese: [README.zh-CN.md](README.zh-CN.md)
