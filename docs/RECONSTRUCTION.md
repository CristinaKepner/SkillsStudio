# Reconstruction Agent · 从视频重建可编辑的 4D 场景

## 用导演台改一个镜头

在本分支安装依赖并启动桌面应用。视频探测和抽帧需要 FFmpeg。离线运行前请先装好它。源码环境里如需本地自动放置人偶，按[导演台构建说明](DIRECTORX.md)准备依赖并运行 `npm run build:directorx`。

```sh
npm ci
npm start
```

1. 进入「技能库 → 3D 长视频」，选影视片段或长片，点击「探索 10 秒白模」或「进入 3D 导演台」。也可以从实验台的 3D 入口打开自己的素材。
2. 从原片进入三维场景后，拖动环绕，右键平移，滚轮缩放。「重播揭示」可重看机位和轨迹出现的过程。系统开启减少动态效果时，首次打开直接进入导演视角。
3. 在左侧切换场次和镜头。点选人偶、道具或相机，再拖动时间线，编辑位置、旋转、尺寸、注视点或视角。修改会写入当前时刻的关键帧。物体的颜色和移除操作作用于整场。空格控制播放，方向键逐帧检查。
4. 「机位回看」显示相机成片，「原片对照」并排显示同一时间的原片。「用当前视角设机位」可把探索视角写入当前镜头。透视相机使用垂直视场角，正交相机使用画面高度。
5. 选目标镜头替换运镜，或先「复制本镜运镜」，打开另一个项目后「应用到本镜」。只在当前应用窗口保留一条运镜。迁移以目标首帧为基准，按镜头长度重定时，按相机到注视点的距离缩放位移。可撤销。
6. 导出 JSON 可继续编辑。PNG、单镜和全片 WebM 都从镜头机位渲染，不带导演台辅助线。WebM 为无声 VP8，最长边 1280 像素，使用 WebCodecs 和内存封装。超大输出请分镜导出。要在 Blender 中继续工作，可[把 JSON 转成 .blend 并核验](../scripts/whitebox/README.md#open-a-studio-v1-program-in-blender)。

## 选择输入

| 选择的文件 | 得到的结果 |
|---|---|
| 一个视频 | 本机检测切点、按视觉相似度分场，用图像运动拟合平移和变焦，生成背景与运动体块。可用时，短片还会估算匿名人物轨迹。 |
| 视频和一份分镜或机位 JSON | 用已有切点和相机。缺失机位的镜头使用视频估计。文件选择框支持多选。 |
| 一份分镜或机位 JSON | 按观测建立场次、机位和显式物体。只提供机位时可自行放置白模。 |
| 已保存的 v1 JSON，可同时选择视频 | 原样打开编辑过的场景和轨迹。所选视频与程序按零秒对齐。视频不写入 JSON。 |

内置案例来自已有 Blender 工程。电影各覆盖一个 10 秒片段，长片覆盖 280 段完整时间线。20 个程序合计 319 个编辑场次、1,533 镜，分场参考段落边界、地点提示和物体数量。不同镜头的物体按时间控制显隐，切换场次不会自动推断同一人物身份。7 个黑场或字幕镜头缺少可拟合实体。多层剪辑取主要画面，复杂网格拟合成几何体并按可见面积筛选，细节、透明度和合成效果可能有差异。

白模程序随应用提供。视频对照使用本地缓存或设置中的预览源。源码目录自带的电影分屏预览可以取左半幅作对照。缺少对应原片时，仍可离线浏览和编辑白模。

单目视频的绝对尺度、遮挡后方和相机与主体的相对运动有多解。**直接导入视频产生的是构图草稿**。光流在 128 × 80 的分析画布上拟合，以 5 米参考平面和 45° 初始视场角起步。局部人物轨迹来自同镜内多次人脸检测，以 0.22 米脸高和 1.72 米身高估算。侧背身、无脸、快速剪辑和多人交叉可能出现漏检或误配。不会识别人物身份。优先提供真实机位和人物标记。

## 隐私与模型

本地重建和命令行工具无需模型。桌面版的本地人偶估算最多处理 120 秒、100 帧。组件缺失或检测失败时保留运动草稿。

配置视觉模型后，桌面应用只对不超过 120 秒且不超过 12 镜的重建提出单次授权。选择本地草稿不会给模型发送画面。选择发送后，每镜最多抽 3 张 JPEG，最长边 768 像素。服务接收最多 36 张不同画面及匿名结构信息。每批 4 镜，可复用 2 张参考帧，校验异常可重试一次，合计最多 6 次请求、80 张次。原片、音频和路径不随请求发送。画面本身可能包含个人信息。模型服务可能收费。视觉结果需通过时间和几何校验，失败回到本地处理。

## Local CLI and program format

Run from the repository root. The CLI never calls a model. Use `--actors` to request the optional local mannequin pass. A complete program retains its timeline and can be paired with a zero-based video for diagnostics. The CLI also reads the bundled Brotli files.

```sh
node scripts/reconstruct.mjs input.mp4 -o draft.json --report trace.json
node scripts/reconstruct.mjs input.mp4 --observations cameras.json --actors -o tracked.json
node scripts/reconstruct.mjs cameras.json -o stage.json
node scripts/reconstruct.mjs resources/whitebox/wb-case-06.json.br -o apartment.json
```

A minimal `cameras.json` defines an observation track. Times are absolute seconds and each shot covers `[start, end)`. The parser also accepts microsecond `startUs`, `endUs` and `cameraKeys`, caption_v3 shot lists and one-based inclusive timing sheets. Shot tracks must tile the duration.

```json
{
  "duration": 2, "width": 1280, "height": 720, "fps": 24,
  "shots": [{
    "start": 0, "end": 2,
    "camera": [
      {"t": 0, "position": [0, 1.6, 5], "target": [0, 1, 0], "fov": 45},
      {"t": 2, "position": [1, 1.6, 4], "target": [0, 1, 0], "fov": 40}
    ]
  }]
}
```

A v1 program adds a title, `scenes[]`, per-scene `objects[]` and `shots[]`, globally unique IDs and names. Positions are in metres, Y up. Object origins are centres. Rotations are XYZW unit quaternions. Camera targets lie on the optical axis. The optional `up` vector controls roll, `gateOffset` gives right/up shift in frame heights, and `orthoHeight` selects orthographic projection in metres for an entire shot. Objects use box, plane, cylinder, sphere or person primitives. Each key carries a time and position. Dimensions, orientation and visibility can change over time.

## Reproducible agent tools

The same program can be refined using a bounded JSON plan. A plan contains at most 64 calls and has no command execution or path arguments. The CLI supplies the source video and creates a fresh diagnostics directory. Use the scene, shot and object IDs from your draft. This example assumes the first auto-generated scene and shot.

```json
[
  {"tool":"search_asset","query":"chair"},
  {"tool":"edit_scene","edits":[{"op":"add","assetId":"chair","sceneId":"scene-1","objectId":"seat","patch":{"position":[0,1,0]}}]},
  {"tool":"render_and_diff","t":0.5},
  {"tool":"optimize_params","maxStep":1,"observations":[{"shotId":"shot-1","objectId":"seat","t":0.5,"x":0.45,"y":0.6}]},
  {"tool":"render_and_diff","t":0.5},
  {"tool":"verify_4d"}
]
```

Save the array as `steps.json` and select a time inside your first shot.

```sh
node scripts/reconstruct.mjs input.mp4 --observations draft.json --plan steps.json --diagnostics checks -o edited.json --report audit.json
```

- `search_asset` searches nine primitive templates by name, category or shape.
- `edit_scene` accepts an atomic list of typed edits. Use `add` with a scene and asset, `update` for base object fields, `key` with an object and time, or `camera` with a shot and time. Supply the changed fields in `patch`.
- `render_and_diff` writes a PNG with the video frame, approximate CPU camera render, edge overlay and top view. Cyan marks source edges, green marks nearby model edges and orange marks unmatched model edges. The two unmatched fractions use different denominators. Texture, occlusions and subtitles affect them.
- `optimize_params` fits object centres to normalized image coordinates from the upper left at fixed axial depth. Movement is bounded by `maxStep` in metres. A lower residual at the supplied points does not establish better full-frame alignment.
- `verify_4d` checks program structure, time coverage and geometry. It reports empty sets, large position jumps and abrupt scale changes as warnings. The runner always verifies the final program.

The output includes `provenance` with assumptions, per-shot estimation evidence and any tool reports. Held-out flow error measures image displacement on the analysis raster. It does not measure metric 3D accuracy. The implementation supplies reconstruction and inspection tools for research. It includes no trained reconstruction checkpoint or benchmark results.

To rebuild the catalogue from compatible source projects, run the [offline exporter](../scripts/whitebox/README.md) followed by `node scripts/pack-whitebox.mjs "$OUT" resources/whitebox`. Only the resulting compressed scene programs are needed at runtime. Run `npm test` and `python3 -m unittest discover -s scripts/whitebox` to check the integration.
