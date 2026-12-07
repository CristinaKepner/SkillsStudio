---
name: seamless-one-take-camera-moves
description: "通过持续平滑的运镜（推拉、平移、跟随）、主体走位遮挡或内部无缝形变，在一个长镜头内完成环境建置、关系递进和情节转折。当用户要求“一镜到底”、“不切镜头”、“无缝换景”、“平滑推拉特写”或“用运镜代替剪辑”时使用本技能，不限实拍风格或动画风格。"
---

# Overview
摒弃传统的硬切剪辑，将多段叙事任务（如交代环境、人物出场、情节高潮）压缩进同一个连续运动的镜头中。本技能提炼了利用AI视频工具实现“一镜到底”的普适性技法，包括：利用推进与拉出转移焦点、利用前景遮挡隐藏视角转换、利用强光爆闪或核心道具串联不同场景，以及利用连续形变（Morphing）实现时空演变。它将原本需要切镜的节点，转化为镜头内部的位移和视觉元素的自然交接。

# When to Use
- 用户明确要求生成“一镜到底 (One-take / Long take)”、“不剪辑”或“0次切镜”的连续镜头。
- 想要在同一个镜头内实现由宏观全景到微观细节（或反之）的推拉过渡。
- 想要在连续向前推进的视觉中（如第一人称POV或跟随飞行）无缝切换截然不同的场景/时代。
- 需要通过人物走位、前景遮挡或身体动作（如转身）来引出新环境，而非依赖镜头切换。

# Inputs
1. **场景与世界观**：起始场景与目标场景（若涉及换景）。
2. **核心主体/向导**：引导观众视线的人物、核心小道具（如怀表、小车）或第一人称视角。
3. **运镜轨迹**：推（Push in）、拉（Pull out）、平移（Pan）、跟随（Tracking）。
4. **“软转场”机制**：形变（Morph）、前景擦身遮挡（Occlusion wipe）、光影爆闪嵌套（Light burst swap）、动作揭示（转身/低头）。
5. **情绪高潮落点**：镜头最终停在的局部细节、定格姿态或极端反差画面。

# Workflow

### 1. 设定起始锚点与关键首帧
使用图像生成工具（如 Midjourney）创建极具质感和纵深感的首帧。若要横向平移，生成超宽画幅的长图；若要人物转身或推近，设计严谨的对称构图或固定空间锚点（如明显的环境地标），确保后续运镜不跑偏。

### 2. 规划运镜与叙事轴线
将传统的分镜脚本改为“按时间顺序的单一运动链”：
- **建立期**：缓慢推近或跟随，展现全局环境与主体背影。
- **递进期**：利用主体向镜头走来、转过身，或镜头持续逼近主体。
- **高潮期**：推近至极微观特写（如停在手部动作、煎蛋的局部），或场景瞬间无缝转换为另一时空。

### 3. 部署隐藏的“转场节点”
在提示词或视频分段拼接处设计视觉掩护：
- **遮挡掩护**：让镜头贴着墙壁、门框或人物肩侧擦过，利用短暂的满屏前景完成切景。
- **光爆掩护**：镜头直冲光源（阳光、火光、霓虹），在全白/全亮瞬间替换环境，但保持构图重心不变。
- **焦点转移**：主体完全不动，让背景因浅景深虚化，或全员执行某个同步动作吸引视线。

### 4. 编写连续动作提示词
在AI视频大模型（如 Kling, Runway Gen-3, Luma）中，将运动路径、主体状态写进同一段提示词中。严禁使用“切到（cut to）”、“不同镜头”等词汇，明确强调“continuous one-take”、“camera completely static”或“smoothly pushes in”。

### 5. 后期加工与视听对齐
- 若单次生成时长不足，使用“尾帧延展（Extend）”功能，并在延长阶段改变运镜方向（如推入改拉出）。
- 运用时间重映射（变速/升降格）：在动作爆发或光效穿梭瞬间降速（慢动作），在平淡走位时加速。
- 铺设连贯的环境音（风声、引擎声）和长线条音乐，在视觉掩护点（光爆、擦过门框）加入“Whoosh”转场音效掩盖极轻微的接缝。

# Prompt Templates

**1. 推拉细节反差（Push-and-Pull Detail）**
> A continuous one-take cinematic shot. In a {environment}, a {subject} is {initial_action}. The camera smoothly pushes in from a medium shot to an extreme close-up of {macro_detail}, showing highly detailed textures. Then, the camera slowly pulls back out to reveal the {subject} now {ending_action}. No cuts, smooth motion.

**2. 道具引导的光爆换景（Prop-guided Light Burst Swap）**
> First part: Camera continuously pushes forward following a {core_prop} flying through {scene_A}. A bright {light_source} bursts into the lens, creating a strong lens flare. 
> Second part (Extend/Match): Maintaining the exact same composition and forward movement, the glare fades to reveal {scene_B}, the {core_prop} is still in the center. Cinematic one-take.

**3. 主观视角的遮挡转场（POV Occlusion Wipe）**
> First-person walking POV, continuous forward push through {scene_description}. A {subject} enters the mid-ground. The camera moves very close and brushes past the {subject}'s shoulder, briefly occluding the frame. No cuts, stable horizon.

**4. 连续形变演化（Continuous Morphing）**
> Stop-motion miniature style, continuous shot. Camera slowly pushes in. A {object_A} on a wooden desk seamlessly and magically morphs into a {object_B}. Shallow depth of field, consistent lighting, no camera cuts.

# QA Checklist
- [ ] 检查整条成片是否出现过“硬切（Hard cut）”或空间瞬间跳变。
- [ ] 运镜方向是否保持了逻辑上的一致（例如：明确的推拉循环、持续的前推、单向平移）？
- [ ] 焦点转移时，核心主体或参照物（道具、背景锚点）的外观特征是否发生严重畸变？
- [ ] 隐形转场处（遮挡、光效）的帧是否自然过渡，是否出现了不协调的残影或两层画面叠加的鬼影？
- [ ] 如果是微缩或特写推拉，画面的景深（浅景深虚化）是否得到了保持？

# Pitfalls
- **指令过载**：在单次提示词中同时要求复杂的运镜（如既要环绕又要推近又要大幅跟拍），会导致AI生成严重形变。应保持运动轨迹单纯。
- **忘记声明无剪辑**：未在提示词中明确写入“no cuts”或“continuous shot”，模型会按照混剪逻辑自行切分镜头。
- **遮挡物缺失**：在使用光爆或遮挡换景时，若两段素材的光效中心/前景物体位置不对齐，拼接或延续生成时会露馅，失去一镜到底的错觉。
- **景别跨度过大导致崩溃**：直接要求从“极大远景”一秒内推到“细胞级微距”，生成极易扭曲；需放慢推进速度，或用光晕打断视觉连贯度来作弊。

# Examples
- **霓虹窄巷主观走位**：使用第一人称POV镜头在积水的雨夜巷道内匀速前行，人物从景深中浮现并转身，镜头贴着人物和卷帘门缝隙“擦身而过”掩盖时空过渡，将悬念和氛围铺垫融合在单次推行中。
- **微缩时钟世界穿梭**：镜头跟随一辆悬空的黄铜发条小车持续向前，冲入一束强烈的逆光后，画面重心不变，但环境已从书本峡谷无缝转换为齿轮山脊，利用视觉盲区实现尺度跨越。
- **神庙权威对峙长镜**：镜头从神庙的对称大全景起步，匀速推近，挑战者从画外走入中景，随后镜头继续不间断地向内推近，最终定格在挑战者拳头抵住兽甲的极微观特写上，用运镜深度的变化代替剪辑来建立压迫感。
