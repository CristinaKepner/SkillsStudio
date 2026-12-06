---
name: window-portal-world-chain
description: "把多个互不相干的场景用\"框中框+持续前推+运动模糊擦除\"缝成一条看似不间断的长镜头。当用户要求\"穿过窗户/门/洞口进入不同世界\"、\"一条镜头串起 N 个场景\"、\"参考图驱动的一镜到底概念片\"、\"多个世界平滑转场\"或\"不用硬切做时空切换\"时使用。适用于品牌概念片、梦境/旅行串烧、产品多场景展示。"
---

# 框景穿窗:一镜串起五个世界

以车窗、水流、格窗这类"框"作为画中画入口,镜头持续前推穿过框体,用横向光流做遮罩,把五个互不相干的参考图世界串成一条不中断的旅程。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 用户提供多张风格不同的参考图,希望合成一支连贯短片
- 要求"穿窗/穿门/钻入洞口"进入另一个世界的转场
- 想要一镜到底的观感但实际由多段生成视频拼接
- 多场景品牌概念片需要统一的转场语法

## Inputs

- N 个目标世界(站点)及其视觉描述
- 每个世界的一张参考图或首帧
- 主入口"框"的形态(车窗/门洞/格窗/洞口等)
- 画幅、时长与整体色调方向

## Workflow

1. 列出站点清单,为每站确定入场介质、站内唯一运动、出场介质。
2. 校验相邻站点的出场/入场介质同色同向,不满足则改其中一站的水面/雾/光带颜色。
3. 生成各站首帧图,统一画幅、光位与对比度。
4. 逐站图生视频,提示词统一写:持续前推、单镜头、无剪辑、强横向运动模糊。
5. 单独生成开场"暗处推向亮框"镜头,末帧做成满屏拉丝。
6. 剪辑对齐接缝:上段末帧纹理与下段首帧纹理方向、速度、颜色匹配,叠加 4-8 帧过渡。
7. 统一调色曲线,只改中间调色相,暗部与高光保持一致。
8. 铺连续音乐与转场 whoosh,检查暂停时接缝是否暴露。

## Techniques

- **框景穿窗转场(portal transition)**：先给一个"框"(车窗、门洞、格窗、洞口)占据画面中央,周围留大面积暗部把框凸显成唯一亮部;然后让镜头沿垂直于框平面的方向匀速前推,推到框边被推出画外、画面只剩框内内容,再接下一个场景的第一帧作为同色/同运动方向的延续。关键是框内外的亮度差要在 2 档以上,且推进速度在穿过瞬间略加速。（见镜头 1, 2）
- **运动模糊遮罩换景**：在镜头内部把横向拉伸的模糊纹理(树影拉丝、水流、光带)做成一条"幕布":上个镜头结尾让画面 100% 被这种纹理填满,下个镜头开头用同方向同速度的纹理起手,再把纹理"揭开"露出新场景。观众的眼睛被运动方向带着走,不认为是切点。（见镜头 1, 2）
- **参考图分段锚定+连续镜头缝合**：把 5 张参考图各当作一个"站点",为每站写清三件事:入场介质(从什么纹理进入)、内部唯一运动(推/滑/升)、出场介质(从什么纹理离开)。相邻两站的出场介质与入场介质必须同色同向,这样即便图与图毫无关系,长镜头也能连贯。（见镜头 1, 2）
- **单一光性贯穿全片**：所有场景都用同一种光逻辑:主光来自画面深处或框外,主体多为剪影,层次全靠体积光。这样不同世界(森林/深海/室内)在观感上属于同一个宇宙,色彩可以变但光的方向和对比度不变。（见镜头 1, 2）
- **首尾同框的闭环结构**：开场用一个"从暗处朝亮框内看"的镜头,结尾再回到"从暗室内朝窗口看"的同构画面(同样是暗室内壁+亮框+一朵花/一簇光),形成出发与抵达的呼应,让抽象旅程有落点。（见镜头 2）
- **速度驱动的节奏而非剪辑节奏**：全片只有极少的剪辑点,节奏由推进速度曲线控制:进入新世界时放慢,换世界前 6-10 帧加速。适合把"慢"变成期待感,而不是靠频繁切换制造刺激。（见镜头 1, 2）

## Structure of the reference

- Format: 16:9, 16.83 s, 2 shots — 极慢,约 7 剪/分钟;两个长镜头内部靠连续推镜与光流遮罩换景,基本没有硬切,节奏由推进速度而非剪辑点控制
- Hook: 前 3 秒:近乎全黑的列车车厢里唯一亮部是一扇圆角金属框车窗,窗外黄绿树林高速横掠并在玻璃上拖出横纹;镜头已经开始向窗框中心推进,观众立刻产生"穿过去会到哪"的预期。
- Beats: 暗场框景建立(车窗=唯一光源的画中画) → 推进并穿过窗框,整帧被横向光流吞没 → 奇幻森林揭示:丁达尔光束+水面花瓣倒影 → 沿水面前推,水面纹理加速成为下一个转场介质 → 深海段落:半透明发光水母群与沉没石造遗迹 → 回到人造框景:八角格纹窗透进斜射光,室内逆光收尾

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–4.1 | MS 起,推进到窗框 CU 直至满帧 | 缓慢推近(dolly in),末段加速穿过窗面 | open | 建立"框=入口"的视觉语法,并用明确的前进矢量把观众推向转场点。 |
| 2 | 4.1–16.8 | EWS 起,逐渐降为 WS 与 CU 交替的滑行视角 | 连续前推+滑行(glide/dolly),中段水流转场时短暂加速与翻滚 | 速度匹配的光流擦除(上一镜的横向拉丝直接变成本镜的水面纹理) | 在同一个长镜头里完成两次"世界切换",用连续运动掩盖跳变,同时给出森林—深海—室内三段色彩与尺度递进。 |

## Prompt templates

### 入口框镜头

```text
Dark enclosed interior, the only light source is a {frame_shape} {frame_object} in the centre of frame; outside it {departure_texture} rushes past with heavy horizontal motion blur. Slow dolly push toward the frame centre until the frame edges exit the image and the whole picture fills with streaking {texture_colour} light. Cinematic, high contrast, deep shadows, {colour_grade}.
```

### 世界站点镜头

```text
Single continuous take, camera glides forward through {world_name}. {key_light_source} creates volumetric beams through {atmosphere_element}; {hero_element} in the foreground, {background_element} fading into haze. Entering from {incoming_texture}, exiting into {outgoing_texture}. No cuts, no camera shake, {lens_look}.
```

### 流体转场段

```text
The surface of {transition_medium} accelerates and distorts into a swirling tunnel, camera plunges through it; on the far side the texture opens into {next_world_name}. Same direction and speed of motion across the transition, heavy motion blur, continuous single take.
```

### 闭环收尾镜头

```text
Dim {interior_type}, a single {frame_shape} window in the back wall lets one slanted sunbeam cut through dust; {hero_object} sits in the beam, foreground furniture reduced to black silhouettes. Static or barely drifting camera, deep shadow, warm highlight, {colour_grade}.
```

## QA checklist

- 暂停在任意接缝处,能否一眼看出是两段素材(应看不出或需要反复找)
- 相邻镜头的运动方向是否一致(都在前推,没有反向)
- 每站是否只有一个明确的运动,而不是推+摇+转同时发生
- 全片光位是否统一(主光都来自框外/画面深处)
- 暗部占比是否足够(≥50%),框/入口是否被暗部凸显
- 首帧与末帧是否构成"暗处看向亮框"的呼应
- 是否有任何字卡、水印或转场花字破坏沉浸

## Pitfalls

- 站内运动太多:一镜里同时推、摇、旋转会让转场无处藏身,每站只保留一个运动
- 相邻站颜色断层:出场是绿色光流、入场却是蓝色水雾,观众立刻感知到剪切
- 框内外亮度差不足:框不亮就无法形成"入口",观众不会期待穿过去
- 转场过渡太短(少于 3 帧):接缝暴露;太长(超过 15 帧)又会变成廉价的叠化
- 把参考图当作风格拼贴而非站点:缺少入场/出场介质设计,只能硬切
- 提示词里写"多镜头"或"镜头切换":模型会自己剪,长镜头感消失

## Likely tools

Seedance(即梦)系列视频生成, 图像关键帧生成模型(如 Midjourney / Nano Banana 一类) — 先用 5 张参考图确定各"世界"的视觉基准;分别做图生视频(每个世界 4-8 秒),提示词里统一指定"镜头持续前推"和前一段的结束纹理作为起始帧;再用同一个运镜母题剪辑时用光流/甩镜过渡缝合,使段与段之间看起来像一条长镜头。 (confidence: medium)

## Open questions

- 听不到音频:音乐类型、是否有旁白、音效位置全部是推测
- 正片全长 28.73 s、平均镜长 2.21 s(约 25 剪/分钟),与筛选片段中仅 2 个长镜头不一致,说明未展示的段落里还有更碎的镜头或内部剪辑点
- 5 张参考图的具体内容与生成顺序未知,无法判断是否用参考视频(reference video)驱动
- 无法确认是单条图生视频直出,还是多段生成后剪辑缝合;接缝处是否有后期光流处理不可考
- 末段"八角格窗+红花+斜射光"与开场车窗的呼应是有意设计还是巧合,无法从文本判断
- 高光过曝与横向拉丝的强度是否包含后期调色/模糊处理,单看帧无法确认


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
