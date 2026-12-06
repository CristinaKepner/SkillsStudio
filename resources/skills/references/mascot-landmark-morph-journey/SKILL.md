---
name: mascot-landmark-morph-journey
description: "帮助把品牌吉祥物或IP放进世界名画、著名地标和名场面中，做成穿越式短片：用发光粒子加漩涡变焦进入画作，借形状相似的物体（如火炬变甜筒）把产品形变植入，最后在名场面里替换角色并反转揭晓。当用户说“让我们的吉祥物穿越名画”“把产品植入地标”“品牌IP世界名画梗”“做个形变转场广告”“AI品牌比赛短片”时使用。"
---

# 雪王闯名画：品牌IP×世界名画的跨维度转场

一支品牌吉祥物穿越名画与地标的AI短片：用发光粒子引导视线进入画作、漩涡变焦跨维度转场、利用形似物（火炬→冰淇淋）做形变，最后在名画名场面里替换角色并用眨眼收尾，把品牌产品自然嵌进人人认识的文化符号里。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 品牌或IP的AI短片参赛作品，需要有文化梗和传播性
- 想把产品自然植入知名符号，而不是硬广告
- 需要几种跨场景的无缝转场方案（漩涡、形变、背身揭晓）

## Inputs

- 品牌吉祥物或IP的参考图（正面、侧面、背面）
- 核心产品及其外形描述
- 想借用的名画、地标或名场面清单（可选，可由agent建议）
- 片长与画幅要求
- 品牌色

## Workflow

1. 分析产品轮廓，列出3至5个形状相似的知名符号部件，选出与产品最匹配的组合。
2. 写三幕分镜：入画（光流加漩涡）→ 形变植入加角色互动 → 名场面背身揭晓加小动作收尾。
3. 定视觉规范：冷色或夜色背景，IP与产品为暖光高亮，统一3D动画质感。
4. 用IP参考图生成每个镜头的首帧和尾帧关键帧，检查IP识别特征是否一致。
5. 转场镜头用首尾帧图生视频，锁定机位，只描述变化的部件。
6. 剪辑：长镜头完成转场，短镜头完成互动；加悬念字幕、AI标识、配乐和音效，结尾渐黑。
7. 按QA清单逐镜头检查后输出。

## Techniques

- **形似物形变转场（地标符号→品牌产品）**：1. 列出品牌产品的轮廓（如甜筒：锥形底座加螺旋顶）。2. 找轮廓相近的世界级符号（火炬、塔尖、王冠等）。3. 先给出同框画面，让角色与符号举着同类物件形成呼应。4. 推到符号特写并锁定机位，用首尾帧生成：首帧是原物，尾帧是品牌产品放在同一底座上，提示词强调“基座不变、只变顶部”。5. 下一镜头让角色与被改造的符号互动（干杯、递送）。（见镜头 3, 4）
- **发光粒子引导加漩涡变焦跨维度转场**：1. 角色背对镜头面向画作或门户。2. 角色挥手，放出一道高亮光流，飞进目标画面并沿其纹理（星空笔触）盘旋。3. 镜头前推，接旋转缩放冲进漩涡中心，直到画面全是纹理。4. 下一场景从漩涡中心的亮点反向展开，就能无缝衔接。光流的运动方向要与镜头推进方向一致。（见镜头 1）
- **名画名场面角色替换加背身揭晓**：1. 选一个观众一眼认出的构图或造型（发型、服装、姿势）。2. 先拍背身或剪影，只露出标志性元素，配一句悬念字幕。3. 转身揭晓：品牌IP穿戴同款造型，保留IP的核心识别特征（王冠、大眼、胡萝卜鼻）。4. 加一个小动作做反差收尾（眨眼、嘴角沾冰淇淋），然后渐黑。（见镜头 5）
- **品牌产品作为贯穿道具**：让产品以不同形态反复出现：权杖、形变物、被递送的礼物、嘴角残留。每个场景至少有一处产品发光或特写，让品牌露出成为剧情的一部分，而不是硬广告。（见镜头 1, 3, 4, 5）
- **冷场景加暖发光主体的视觉焦点**：背景统一压成深蓝或夜色，只让角色与产品带暖光或高亮，观众的视线会自动落在品牌元素上；角色的品牌色（白、红）保持饱和。（见镜头 1, 2, 3, 4）

## Structure of the reference

- Format: 16:9, 20.05 s, 5 shots — 中速叙事。所选片段约20秒共5个镜头，约15次切/分钟；全片约11次切/分钟。转场主要放在镜头内部完成（推镜、漩涡、形变），不靠硬切，长镜头（6秒以上）和短镜头（1.6至3秒）交替出现。
- Hook: 片段开头，吉祥物戴墨镜、手持发光的冰淇淋权杖，站在美术馆里一幅名画（星空）前，低机位让它看起来很有气势。随后它转身挥手，一道白色光流飞进画中卷成漩涡，镜头跟着被吸进笔触漩涡。观众会被“光流会把我们带去哪”的悬念留住。
- Beats: 进入：美术馆中吉祥物与名画对峙 → 发光粒子入画 → 漩涡变焦穿越进画中世界 → 高潮：吉祥物飞向地标（自由女神） → 推到火炬特写 → 火炬形变为冰淇淋 → 角色与雕像举杯互动 → 收尾：背身的名画人物（蒙娜丽莎发型与衣着）+字幕“是谁？” → 转头揭晓是吉祥物 → 眨眼 → 渐黑

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 4.0–10.3 | WS→ECU（推进后进入画面肌理） | 先缓慢前推，后段转为螺旋旋转加变焦冲入（漩涡变焦） | open | 建立世界观：从现实空间“激活”名画，用光流引导视线，再用漩涡完成跨维度转场，为之后的穿越旅程开门。 |
| 2 | 37.8–39.4 | MS（角色）/WS（背景地标） | 跟随角色前移 | cut | 交代新地点和运动方向，用背身飞行把观众视线带向下一个“玩梗对象”。 |
| 3 | 39.4–42.7 | MS→CU（火炬特写） | 从角色与雕像同框推到火炬特写，镜头内完成形变 | cut | 整段的核心梗：利用火炬和冰淇淋甜筒形状相近来做形变，把品牌产品植入地标符号。 |
| 4 | 42.7–44.8 | MS | 基本静止，轻微漂移 | cut | 把形变落到角色互动上：地标“拟人化”接受品牌产品，强化品牌联想和趣味。 |
| 5 | 64.0–70.8 | MCU→CU | 缓慢推进，最后渐黑 | cut | 收尾反转：借名画最著名的构图做角色替换，用背身悬念、转头揭晓再加眨眼形成反差，记忆点落在品牌IP上。 |

## Prompt templates

### 漩涡入画

```text
Low-angle wide shot in a dim {gallery_color} museum, {mascot_description} holding a glowing {product_as_prop} stands before a framed {artwork_style} painting of {artwork_subject}; the mascot turns its back and waves, a stream of glowing {particle_color} particles flies into the painting and swirls along its brushstrokes; camera pushes in and spins into the vortex until the frame is filled with rotating {artwork_texture}, bright center light, 3D animated film look
```

### 形似物形变

```text
Locked low-angle close-up of the {landmark_part} of {landmark_description} against a {sky_description}; the {original_element} smoothly morphs into a {product_description}, the {unchanged_base} stays exactly the same, no camera movement, warm glow on the object, 3D stylized cinematic render
```

### 地标互动

```text
Medium shot at night in front of {city_skyline}, {mascot_description} floats happily raising {product}, in the foreground the {landmark_material} hand of {landmark_description} holds a {product} toward camera like a toast, floating golden sparkles, 3D animated film style
```

### 名场面背身揭晓

```text
Medium close-up from behind of a figure with {iconic_hairstyle} and {iconic_costume} in front of an ornate frame showing {famous_portrait_background}; the figure turns around to reveal {mascot_description} wearing the same {iconic_hairstyle} and {iconic_costume}, {product_trace_on_face}, it {small_gesture} at the camera, {period_lighting}, slow push in, fade to black
```

## QA checklist

- IP的识别特征（王冠、眼睛、鼻子、品牌色等）在每个镜头里都保持一致
- 每个场景都有产品露出，且至少一次是剧情性植入（形变或互动）
- 形变镜头中底座或背景不变，只有目标部件变化，前后形状确实相似
- 漩涡或光流的运动方向与镜头推进方向一致，转场没有跳帧感
- 背景冷暗、主体暖亮，视线焦点落在IP或产品上
- 结尾有悬念、揭晓、小动作三个步骤，最后渐黑或定格
- 画面上有AI生成标识（参赛或平台要求）

## Pitfalls

- 形似度不够时形变会显得生硬，应选轮廓相近的部件，并分两段生成后再接起来
- IP造型在多次生成中走样，必须使用参考图或主体一致性功能，并逐帧检查
- 名画被模型重绘失真，应先单独生成高还原度的画作关键帧再做图生视频
- 形变时机位漂移会破坏魔术感，提示词要强调 locked camera
- 植入过密会变成硬广，每幕集中一个产品梗即可
- 真实人物肖像替换要避免涉及在世真人，只用公共领域的名画造型

## Likely tools

可灵 Kling, 海螺 Hailuo / MiniMax, 即梦 Jimeng / Seedance, Midjourney 或即梦图片（关键帧）, 剪映 / CapCut（剪辑与字幕） — 推测流程：先用品牌吉祥物参考图做角色一致性（参考图生图或主体参考），为每个场景生成关键帧，名画和地标场景单独出图；形变与漩涡段用首尾帧图生视频；结尾的背身转头用首帧加尾帧控制。最后在剪映里拼接、调色、加字幕、加“AI生成”标识，再配乐、加音效。 (confidence: low)

## Open questions

- 无法听到音频：配乐类型、是否有旁白或角色配音、音效位置都是推测
- 具体使用的生成模型和是否借助3D软件或后期合成无法确认
- 镜头3内从同框到火炬特写是否为一次生成的推镜，还是两段生成后拼接，帧图无法确定
- 筛选片段之外的剧情（如中间穿越了哪些其他名画或地标）未覆盖
- “是谁？”字幕是对白还是旁白提示不确定
