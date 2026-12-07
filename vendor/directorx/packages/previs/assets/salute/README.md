# Local Salute motion source

`Salute.fbx` was supplied by the project owner from `input/Salute.fbx`. It contains 65 Mixamo-named bones and a 2.833333-second `mixamo.com` animation with 53 channels. The motion library exposes it as **敬礼 / Salute**, stable ID `builtin.salute.v1`.

The desktop runtime bundles deterministic data from `../../src/assets/salute-rig.json`, including the original bone transforms and quaternion animation tracks. Regenerate from the repository root:

```sh
node tools/extract-walking-rig.mjs packages/previs/assets/salute/Salute.fbx salute
```

The JSON records the source SHA-256, scale and extraction settings. The rig preserves the 65 original joints plus the app's stable scene root. It uses the same semantic IDs and 1.8 m normalization as Walking. Root X/Z movement is removed; vertical hip movement and the supplied full-body motion remain. Scene paths therefore control travel independently. Loop speed and stretch-to-event playback use the same sampler in the viewport, preview and export. Runtime playback requires neither network access nor FBX parsing.

The app generates whitebox geometry and retains character colors. The original FBX is retained as the reproducible owner-supplied source; this is not a separate stock-asset licensing claim.

Chinese: [README.zh-CN.md](README.zh-CN.md)
