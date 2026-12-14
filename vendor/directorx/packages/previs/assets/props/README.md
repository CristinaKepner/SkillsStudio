# Legacy Sand3D props

[中文](README.zh-CN.md)

Ten actual mesh assets selected from [Sandflow/sand3d-objaverse](https://huggingface.co/datasets/Sandflow/sand3d-objaverse), pinned to dataset revision `92dd5858c177734782734c20f20b2de522b229bf`. The dataset contains Sand3D reconstructions of Objaverse objects, not the original textured Objaverse GLBs. Each selected row records source license **CC-BY-4.0** and `license_status=ok`.

- `manifest.json`: stable IDs, Chinese/English names, original attribution, source paths, byte counts and SHA256 hashes.
- The cloud compatibility pack contains indexed triangle meshes, centered in a unit bounding box, Y up; `size` restores the source dimensions in metres. `materials` and contiguous `groups` preserve the source part assignments.
- The ten source USD files total **1,647,254 bytes**. The **342,147-byte** mesh JSON is published to the private DirectorX release. Existing scenes and reference layouts load it on first use and then use the verified local cache.
- The **Asset library → Objects** tab and the Director tools `previs_cloud_assets` and `previs_place_cloud_asset` use the current cloud catalog. Old props in a scene retain their materials, dimensions, IDs and credits.
- The editor, clean preview and video export use the same `ProgramProjection` geometry. Library meshes are retained while scrubbing/playing and disposed on deletion. Interaction/collision planning continues to use the object's bounding box rather than exact triangle collision.
- Props are set dressing: the pendant model does not create a light automatically. Add a light through the Lights tool when illumination is needed.

## Colors and materials

All ten selected USD files contain authored constant materials: nineteen in total. They preserve base color, roughness, metallic response and opacity; some also use clearcoat. None contains image texture shaders or packaged texture images, so there are no original wood-grain, logo or photographic texture maps to restore. These are the Sand3D reconstruction materials, not a claim to reproduce the original Objaverse asset exactly.

The importer keeps scene-linear USD colors without applying a second sRGB conversion. The editor, placement preview, clean preview and export share the same Three.js material rendering. An explicit scene-object color overrides the palette while retaining the other material properties; removing that override restores the source colors. The former whitebox importer discarded these materials; existing saved library objects now use source materials automatically without a document migration.

## License and modifications

The bundled geometry is distributed under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/). Retain the credits below and the license link when redistributing it. Original attribution is also available in the app's collapsed **Model credits and license** section.

The dataset authors rewrote the source objects as Sand3D programs. MossCreate then flattened USD mesh transforms, converted Z-up to Y-up, centered/normalized coordinates, rounded coordinates to six decimals and retained the source constant UsdPreviewSurface materials with their mesh-part assignments. The authored metre dimensions and original triangle topology remain. Original source titles are kept as supplied by the dataset, including its occasional encoding errors; localized display names describe the reconstructed shapes. No dataset Python program is executed.

| Asset | Attribution supplied by dataset | Source USD SHA256 |
| --- | --- | --- |
| Wardrobe / 衣柜 | "Closet" by felipeEBr, https://sketchfab.com/3d-models/000bef5af9d442bc9e3eaf61e03dfc38, CC-BY-4.0; modified: rewritten as a sand3d program | `cc5161fb19531a2bc4397203823b40118d46adf70084bca656fd67bb32534227` |
| Hall cabinet / 玄关柜 | "03 Hallway Sonoma Skerchfab 21" by vestram, https://sketchfab.com/3d-models/013731a209714e20903d362c42dfedde, CC-BY-4.0; modified: rewritten as a sand3d program | `12fc99578ba26ccaf46457f4cd771e0dabd78cb0d9739deef1c898370e7e979f` |
| Step stool / 折叠梯 | "Step Stool" by prototechworkbench, https://sketchfab.com/3d-models/01ed1e890f7f48fe8923a3bcb05b1a70, CC-BY-4.0; modified: rewritten as a sand3d program | `26d47698f38876ff1e1a7449a75454f2db20c53180e3815131f1d43d59956640` |
| Easel / 画架 | "low poly easel" by orionite2, https://sketchfab.com/3d-models/020d8ccf514f42b5b828dffd9cb4a44f, CC-BY-4.0; modified: rewritten as a sand3d program | `a3d6db7bad0f1243008cb64db5aa3434be954ebd83f8c46fc29fdc5da339e7aa` |
| Bookcase / 书柜 | "Bookcase" by calliekoch, https://sketchfab.com/3d-models/02d05bc162014eab8b2abc075948a645, CC-BY-4.0; modified: rewritten as a sand3d program | `6431bbaa5271271c75730a83ef3ec70ff60584965f3f8f7783978b59894df16e` |
| Trestle table / 桌子 | "стол игровой" by basil330, https://sketchfab.com/3d-models/03b66f07e5ab4f549ce8712c71c7ed45, CC-BY-4.0; modified: rewritten as a sand3d program | `c6ee3065045af409f5d6a4744182b72b0644a5ce34b75e78421251a38cba8f2c` |
| Drink can / 饮料罐 | "Bud Light Platinum Seltzer Blood Orange" by johnnokomis, https://sketchfab.com/3d-models/000bb73b0f654ec3980c2051e07764dd, CC-BY-4.0; modified: rewritten as a sand3d program | `7927930a5a0d730444082fb81ecf2b7dc8ae2bad5b2b8c663aeb44b36fbcf310` |
| Pendant light / 吊灯 | "Divinare 1611/04 SP-1" by svetmagaz, https://sketchfab.com/3d-models/0212f107d80842d68ec3f207b081e2ca, CC-BY-4.0; modified: rewritten as a sand3d program | `d1d393b020bf7bd18307fa8066fea3cafa11eb2f0f641d35a7b88fdba5a7b865` |
| Cable spool / 电缆卷 | "Medium Cable Roll" by jkvarel1701, https://sketchfab.com/3d-models/02539f11fd3d4a3ca6b4a20b37a21fbe, CC-BY-4.0; modified: rewritten as a sand3d program | `a0e10734daad38b7b0352a3141b3820f1605a48230183172ddef7ab128f049cf` |
| Storage box / 收纳盒 | "pencil holder" by knok1211, https://sketchfab.com/3d-models/045bea709874429f89945a03dc150cc3, CC-BY-4.0; modified: rewritten as a sand3d program | `8d8a89466c466154266cff5dfe78c8c8fdd7e551d3f20323bf7848339d50a3df` |

## Reproduce

With Python 3.10 or later, install the development-only official OpenUSD bindings:

```powershell
python -m pip install usd-core==26.8
python tools/extract-sand3d-props.py --cache input/sand3d-props
```

Run from the worktree root. The extractor downloads only the ten pinned files, verifies byte counts and hashes, rejects external references/non-triangular faces, and writes the baked JSON. The raw USD cache is not shipped. Do not add new catalog entries without baking their corresponding meshes and validating the library tests.
