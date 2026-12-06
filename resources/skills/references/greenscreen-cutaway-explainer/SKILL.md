---
name: greenscreen-cutaway-explainer
description: "为科普/原理讲解类竖屏短视频设计“绿幕真人口播+3D等轴测剖面动画”的包装：主持人固定在角落，背景依次切换旧认知实拍、剖面模型、内部特写和理想成品，配逐词字幕。当用户说“做个原理拆解视频”“绿幕口播配3D剖面”“像科普爆款那样讲清楚某个结构/系统”“explain how X works with cutaway animation”时使用。"
---

# 绿幕口播 + 3D剖面动画的原理拆解包装

真人绿幕抠像固定在画面左下角持续口播，背景按“传统现状实拍 → 3D等轴测剖面 → 推近到内部细节 → 理想成品美景”的顺序快速切换，配合逐词黄色字幕，把一个技术原理压缩到15秒里讲清楚并完成叙事转折。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要用短视频解释一个建筑、工程、自然或设备系统的内部原理
- 有真人口播，但缺少能讲清原理的画面
- 想把枯燥的技术内容包装成快节奏的竖屏爆款科普
- 需要在口播中做“过去vs现在/普通vs更好”的叙事转折

## Inputs

- 主题与要解释的系统名称
- 口播稿或要点（含转折句）
- 主持人绿幕口播视频（或同意使用虚拟主持人）
- 目标时长与平台
- 配色偏好（可选）

## Workflow

1. 把口播稿按句拆成节拍，标注每句属于：旧认知 / 转折 / 原理 / 微观证据 / 成品收束。
2. 为每个节拍指定一种背景类型：普通实拍、等轴测剖面全貌、剖面推近高亮、写实内部截面、理想成品大景。
3. 用模板生成剖面图，保证同一系统在多张图中结构、配色、视角一致（固定种子或用参考图）。
4. 生成写实截面特写，并用首尾帧图生视频做“推进/下潜”镜头。
5. 生成转折用的成品大景图，计划在转折词处以<1秒短镜头切入。
6. 剪辑：主持人抠像放左下角约1/3高度，背景按句硬切，普通镜头1.5–3秒，核心原理镜头5–7秒。
7. 加逐词字幕（黄色粗体黑描边，画面中部），叠加或校对蓝色流向箭头，垫低音量BGM。
8. 按QA清单检查后导出9:16。

## Techniques

- **绿幕主持人固定角落 + 背景全屏换素材**：1) 用纯色背景拍一条完整口播；2) 抠像后放在左下角，裁到胸部以上，约占画面高度35%；3) 背景每1.5–3秒按台词节点换一张图/一段动画，主持人位置全程不动，形成稳定“锚点”。（见镜头 1, 2, 3, 4, 5）
- **等轴测3D剖面 + 流向箭头讲原理**：为要解释的系统生成悬浮在纯暗色背景上的等轴测剖面模型，露出内部分层、管路和关键部件；叠加粗蓝色箭头标流向；先给全貌，再推近并把要讲的分区用荧光色高亮。（见镜头 2, 3, 4）
- **旧认知 → 剖面 → 微观 → 理想成品的四段式视觉叙事**：同一主题按“熟悉的普通实拍→示意剖面→内部写实特写→理想化成品大景”排列，每一步信息层级递进，最后用好看的成品大景收尾并接下一段。（见镜头 1, 2, 4, 5）
- **由示意推进到写实的连续推镜**：用图生视频首尾帧：首帧为剖面全貌，尾帧为同一区域写实特写，提示词写“camera pushes in and dives into”，让观众感觉“钻进模型内部”。（见镜头 4）
- **逐词黄色字幕放在画面中部**：用自动字幕，每次只显示1–3个词，黄色粗体+黑描边，放在画面中部（主持人头部上方），避免遮挡主持人和底部UI。（见镜头 1, 2, 3, 4, 5）
- **转折词配短镜头抢拍**：在“So instead / But / 于是”等转折词处插入不到1秒的新画面，硬切抢在下一句之前出现，制造节奏推进感。（见镜头 5）

## Structure of the reference

- Format: 9:16, 14.93 s, 5 shots — 快节奏解说剪辑：所选片段约15秒内5个镜头，约20次切换/分钟（全片实测22.88次/分钟）。镜头时长1.6–3秒为主，讲原理的核心镜头拉长到6.7秒，转折处用0.66秒短镜头抢节奏。
- Hook: 片段开头用一张观众熟悉的普通后院泳池实拍作为“旧认知”，主持人正面口播，字幕“became the…”制造“后来变成了什么”的悬念；1.6秒后背景突然切到高饱和3D剖面模型，视觉信息量跳升，带出“1980s”这个时间节点，构成转折钩子。
- Beats: 旧认知：熟悉的传统方案实拍（普通氯水泳池） → 转折：切到3D等轴测剖面，引出年代/新方案 → 拆解：推近剖面，高亮功能分区，蓝色箭头标出水流路径和水泵 → 微观证据：进入砾石层/植物根系特写，箭头表示水流上升与净化 → 收束过渡：切到理想化成品实景（度假村天然泳池），字幕“So instead”引入下一段

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 39.3–42.3 | WS | 静态（背景可能有轻微缓推） | open | 建立“传统方案”的现实参照，作为后续对比的基准 |
| 2 | 42.3–43.9 | WS | 缓慢推近/轻微旋转 | 硬切 | 视觉跳变制造转折，把抽象系统变成一眼能看懂的模型 |
| 3 | 43.9–46.9 | MS | 推近 | 硬切（同一模型的跳切推近） | 用高亮+箭头定位关键部件，讲清工作原理的第一步 |
| 4 | 51.6–58.3 | 从WS推进到CU | 持续推近并下潜（剖面→内部特写，疑似连续生成或缩放转场） | 硬切 | 从示意模型进入“微观证据”，用写实细节让原理可信，是信息密度最高的镜头 |
| 5 | 58.3–58.9 | WS | 静态或轻微漂移 | 硬切 | 给出理想成品画面作为情绪奖励，同时用“So instead”抢拍引入下一段 |

## Prompt templates

### 旧认知实拍

```text
Vertical 9:16 realistic smartphone photo of an ordinary {conventional_version_of_subject} in {everyday_setting}, {weather_light} light, unremarkable amateur look, lower-left area kept simple for a presenter overlay
```

### 等轴测剖面全貌

```text
Isometric 3D cutaway diorama of a {system}, floating on a dark {background_color} gradient background, cross-section revealing {internal_layers_and_parts}, bold glowing blue arrows showing {flow_type} flow, clean studio lighting, high-detail educational render, 9:16
```

### 剖面推近高亮

```text
Closer isometric view of the same {system} cutaway, the {key_zone} highlighted with a glowing {highlight_color} overlay, blue curved arrows tracing the path through {components}, dark background, slow camera push-in, 9:16
```

### 剖面下潜到写实特写（图生视频）

```text
Start frame: isometric cutaway of {system}. End frame: realistic side cross-section close-up of {micro_detail}. Camera smoothly pushes in and dives into the model, blue upward arrows showing {process}, bright natural light, photorealistic macro texture, 9:16
```

### 理想成品大景

```text
Vertical high-angle photo of a stunning {ideal_version_of_subject} at {aspirational_location}, vivid {season} sunlight, saturated colours, people enjoying it, inviting postcard look, 9:16
```

## QA checklist

- 主持人全程固定在同一角落，大小一致，抠像边缘无明显绿边
- 背景至少包含：一张普通实拍、两张以上同一系统的剖面图、一张写实特写、一张成品大景
- 剖面图之间结构、配色、视角保持一致
- 每张剖面/特写都有清晰的流向箭头或高亮，看图就能理解在讲哪一部分
- 字幕每次1–3词、位于画面中部，不遮挡主持人脸和关键箭头
- 普通镜头≤3秒，核心原理镜头≤7秒，转折词处有<1秒短镜头
- 画面顺序与口播内容逐句对应，没有图文不符

## Pitfalls

- 多张剖面图结构对不上（管道位置、分区变化），观众会困惑——用参考图或同一张图裁切推近
- AI生成的箭头方向错误或乱飘，最好后期统一叠加矢量箭头
- 主持人太大会遮住剖面关键部件，生成背景时把重点放在画面上半部和右侧
- 全程都是3D渲染会显得假，需要一张平凡的真实照片做对比锚点
- 字幕放在底部会被平台UI和主持人挡住
- 写实特写出现明显AI瑕疵（鱼、植物变形），缩短时长或用遮挡掩盖

## Likely tools

CapCut/剪映（绿幕抠像、自动字幕）, Midjourney 或 GPT-Image/Nano Banana 一类图像模型（等轴测剖面图、写实截面图）, Kling / Runway / Hailuo 一类图生视频模型（剖面推近、下潜镜头） — 先写口播稿并录制绿幕真人口播；按句子拆分需要的画面；用图像模型生成剖面图与写实截面图（箭头可能是生成时直接画入，或后期叠加）；用图生视频做推近/首尾帧过渡；实拍类背景可能来自素材库或网络图片；最后在CapCut中抠像、排布到左下角、加逐词字幕和BGM。 (confidence: low)

## Open questions

- 来源标题为“Colosseum Secrets”且帖子写的是罗马斗兽场工程，但所选片段画面内容是天然泳池/生物过滤系统，可能是素材标注错误或合集内容，无法确认。
- 听不到音频，口播内容、是否有背景音乐和音效均为推测。
- 主持人是真人绿幕拍摄还是AI数字人无法完全确定，从画面看更像真人抠像。
- 蓝色箭头是生成图像时自带还是后期叠加无法判断。
- 镜头4中剖面到写实特写是一段连续生成的推镜还是帧内转场/缩放拼接，关键帧不足以确定。
- 具体使用的图像和视频生成模型无法从画面确认。
