# L2 Alpha mannequin

The project owner supplied `Zombie Stand Up.fbx`. Its SHA-256 is `60574723052b231fb669f8b06570e27424e395ff19b7a843efcd2841dc78e705`.

The L2 character uses the `Alpha_Surface` and `Alpha_Joints` meshes from this file. Together they contain 55,320 triangles. The 52 skin joints cover the torso, limbs and all three segments of each finger. The stage also uses head, fingertip and toe endpoints as editing markers. Existing scene actions drive the Alpha skeleton around its native pivots, and the actor's identity color supplies its material.

Run the following command from the worktree root to regenerate the skin-only GLB.

```sh
node tools/extract-l2-mannequin.mjs
```

Chinese: [README.zh-CN.md](README.zh-CN.md)
