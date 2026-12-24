# Reconstruction Agent · 从视频重建可编辑的 4D 场景

## 用导演台改一个镜头

在本分支安装依赖并启动桌面应用。视频探测和抽帧需要 FFmpeg。离线运行前请先装好它。

```sh
npm ci
npm start
```

1. 进入「技能库 → 3D 长视频」，选影视片段或长片，点击「探索 10 秒白模」或「进入 3D 导演台」。也可以从实验台的 3D 入口打开自己的素材。
2. 从原片进入三维场景后，拖动环绕，右键平移，滚轮缩放。「重播揭示」可重看机位和轨迹出现的过程。系统开启减少动态效果时，首次打开直接进入导演视角。
3. 在左侧切换场次和镜头。选择静态布景后修改位置、旋转、尺寸或颜色，全场所有机位会看到同一份改动。「转为动画并插帧」可以开始逐时刻编辑。编辑摄影机只改当前镜头。空格控制播放，方向键逐帧检查。
4. 「机位回看」显示相机成片，「原片对照」并排显示同一时间的原片。「用当前视角设机位」可把探索视角写入当前镜头。透视相机使用垂直视场角，正交相机使用画面高度。
5. 选目标镜头替换运镜，或先「复制本镜运镜」，打开另一个项目后「应用到本镜」。只在当前应用窗口保留一条运镜。迁移以目标首帧为基准，按镜头长度重定时，按相机到注视点的距离缩放位移。可撤销。
6. 导出 JSON 可继续编辑。PNG、单镜和全片 WebM 都从镜头机位渲染，不带导演台辅助线。WebM 为无声 VP8，最长边 1280 像素，使用 WebCodecs 和内存封装。超大输出请分镜导出。要在 Blender 中继续工作，可[把 JSON 转成 .blend 并核验](../scripts/whitebox/README.md#open-a-studio-v1-program-in-blender)。

## 选择输入

| 选择的文件 | 得到的结果 |
|---|---|
| 一个视频 | 本机检测切点、按环境相似度分场，以画面运动估计相机。每场共用静态布景，切镜只切换相机轨迹。 |
| 视频和一份分镜或机位 JSON | 用已有切点和相机。缺失机位的镜头使用视频估计。文件选择框支持多选。 |
| 一份分镜或机位 JSON | 按观测建立场次、机位和显式物体。只提供机位时可自行放置白模。 |
| 已保存的 v1 JSON，可同时选择视频 | 原样打开编辑过的场景和轨迹。所选视频与程序按零秒对齐。视频不写入 JSON。 |

内置案例来自已有 Blender 工程。电影各覆盖一个 10 秒片段，长片覆盖 280 段完整时间线。20 个程序合计 319 个编辑场次、1,533 镜，分场参考段落边界、地点提示和物体数量。不同镜头的物体按时间控制显隐，切换场次不会自动推断同一人物身份。7 个黑场或字幕镜头缺少可拟合实体。多层剪辑取主要画面，复杂网格拟合成几何体并按可见面积筛选，细节、透明度和合成效果可能有差异。

白模程序随应用提供。视频对照使用本地缓存或设置中的预览源。源码目录自带的电影分屏预览可以取左半幅作对照。缺少对应原片时，仍可离线浏览和编辑白模。

同一场的镜头按时间排列。程序会用稳定的结构边界或重复出现的静物对齐不同机位，尽量保留已有相机和用户摆放的资产。各镜头观察到的不同物件不会仅因类别相同而合并。剪辑返回先前的地点时，若中间隔了另一场，仍会新建场次以保持时间连续。

单目视频的绝对尺度、遮挡后方和相机与主体的相对运动有多解。**自动重建用于构图与运镜预演**。光流在 128 × 80 的分析画布上拟合，以 5 米参考平面和 45° 初始视场角起步。共同参照物不足时会保留估算机位和未配准的局部物体，可能出现重叠。优先提供实际机位或分场信息。

## 在手机上试用

首屏为 Personal Agent。选动机、写一句话后可直接生成拍摄清单。想看布景时点「看 3D 示例」。已有素材可直接导入，选择某条建议看原镜和新机位，或预演整片并一次采用。详见[手机操作](IPHONE.md)和[电脑端验证](STORY-LAB.md)。

1. 用支持 WebGL 2 的手机浏览器打开体验页。示例「午后客厅」为手工搭建的三机位场景。点底部镜头切换视角，单指旋转、双指缩放。
2. 在全景中点茶几，或从物件列表选择茶几。调整位置后切到另一个镜头，点「原机位」检查构图。菜单可导出 JSON，在手机或桌面继续编辑。
3. 点「导入视频」，选择手机能解码的本地短片。浏览器先在本机分析切点，约每秒采 6 帧、最多 480 帧，按 30 fps 编辑。长片和快速切换的镜头可能漏检。建议从共同参照物清晰、含两三个机位的短片开始。
4. 在启用视觉服务的私有站点，时长不超过 120 秒、镜头不超过 12 个时，会显示本片镜头数、抽样帧数和时长。选择「用 Gemini 重建」发送抽样画面，或选择「仅本机」使用本地分层白模。超出限制时直接生成本机结果。每次导入都需要单独授权。
5. 顶部的「Gemini」「部分增强」和「本机」表示这次导入的实际结果。点右上角菜单可查看覆盖的镜头数或回退原因。切到后台或锁屏可能中断手机浏览器处理，建议等待完成再切换应用。导出 JSON 会保留布景、机位和诊断数据，原视频和抽帧均不写入工程。

### 部署选项

执行 `npm ci --ignore-scripts` 后，可选择以下构建方式。

- `npm run build:mobile` 生成本机处理版。在 HTTPS 上托管 `dist/mobile`，无需密钥。此版和之前下载的离线 HTML 没有在线视觉授权入口。
- `npm run build:mobile:service` 生成单文件 ES 模块 `dist/service/index.js`，供具备访问控制的私有 Worker 部署。可在 `--` 后指定输出路径。仅该构建会启用视觉入口。宿主必须在所有路径校验登录身份并限制为所有者使用。不要将带计费能力的接口对匿名访客开放。变更受众前应先关闭服务或另行接入服务端用户授权和限额。
- 在宿主的运行时秘密管理中配置 `SCENE_VISION_URL` 和 `SCENE_VISION_KEY`。前者是支持 Gemini 3.8 Flash 的 HTTPS 网关完整地址，路径以 `/chat/completions` 结尾。两者均不进入客户端或构建产物。服务端仅接受同源、结构受限的视觉批次。并发保护按 Worker 实例生效，不能作为账户级费用上限。建议在模型服务端配置用量上限。

## 隐私与模型

自定义视频默认只在本机处理。重建流程不会运行人脸检测或人物跟踪，视觉模型只请求环境、布景和道具。历史工程及手动提供的标记会保留。画面中的人仍可能出现在原片和抽帧中，程序不提供自动打码。

手机私有版和已配置视觉模型的桌面版仅对不超过 120 秒且不超过 12 镜的短片提出授权。选择本机模式不会发送任何画面。选择视觉重建后，每镜最多抽 3 张 JPEG，最长边 768 像素。手机通过同源服务端转发至模型网关。每片最多发送 36 张不同画面及匿名结构信息。每批 4 镜，可复用 2 张参考帧，校验异常可重试一次，合计最多 6 次请求、80 张次。原片、音频和路径不随请求发送。画面本身可能包含个人信息。模型服务可能收费。取消可停止后续发送，已发出的请求仍可能被处理和计费。

## Local CLI and program format

Run from the repository root. The CLI stays local unless you enable `--vision` for the selected video and supply a model and `SKILLSLAB_VISION_KEY`. A complete program retains its timeline and can be paired with a zero-based video for diagnostics. The CLI also reads the bundled Brotli files.

```sh
node scripts/reconstruct.mjs input.mp4 -o draft.json --report trace.json
node scripts/reconstruct.mjs input.mp4 --observations cameras.json -o tracked.json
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
- `optimize_params` fits object centres to normalized coordinates from the upper left. For a shared prop it estimates one position across views. Single marks use fixed axial depth. Movement is bounded by `maxStep` in metres. A lower residual at the supplied points does not establish better full-frame alignment.
- `verify_4d` checks program structure, time coverage and geometry. It reports empty sets, large position jumps and abrupt scale changes as warnings. The runner always verifies the final program.

The program includes `provenance` with per-shot estimates and tool reports. Each solved scene has a `space` record. Its `shots` list includes the alignment method, matched landmarks and residuals when available. A `local` shot retains its original camera estimate. Shared objects have `shared: true`, no animation keys and, when reconstructed, a `sourceShots` list of contributing views. This list records evidence and does not restrict visibility. Supplied tracks and unregistered props can keep time-local visibility. Held-out flow error measures image displacement on the analysis raster. It does not measure metric 3D accuracy.

To rebuild the catalogue from compatible source projects, run the [offline exporter](../scripts/whitebox/README.md) followed by `node scripts/pack-whitebox.mjs "$OUT" resources/whitebox`. Only the resulting compressed scene programs are needed at runtime. Run `npm test` and `python3 -m unittest discover -s scripts/whitebox` to check the integration.
