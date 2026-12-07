---
name: rube-goldberg-process-montage
description: "生成一段皮克斯3D动画风格的快节奏制作过程，结合鲁布·戈德堡式的趣味机械联动与极特写蒙太奇，适用于美食、手工艺或带有繁琐工序题材的趣味化展现。"
---

# 鲁布·戈德堡式趣味咖啡制作蒙太奇

通过皮克斯风格的3D动画和夸张的鲁布·戈德堡机械联动，结合快节奏特写蒙太奇，展现极具趣味性的咖啡制作过程。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 想展示制作过程但不想拍成枯燥流水账时
- 需要制作带有美式3D动画质感的高质量创意视频时
- 想用夸张幽默的手法表现工艺细节和品质时

## Inputs

- setting (故事发生的场景，如魔法实验室、复古汉堡店)
- characters (互动的角色描述)
- product (最终要完成的成品)
- whimsical_elements (用于替代常规步骤的趣味机械或玩具元素)

## Workflow

1. 步骤1：生成角色互动的起幅镜头，交代 {setting} 和 {characters}，奠定轻松基调。
2. 步骤2：生成中景镜头，展示 {whimsical_elements} 正在以一种夸张、复杂但有趣的方式传递制作 {product} 所需的原料。
3. 步骤3：生成一系列 {product} 核心工艺的极特写（ECU）镜头，展现材质的物理变化（如粉末掉落、液体飞溅、高温烘烤）。
4. 步骤4：生成一个特写镜头作为Payoff，展示完美无瑕的 {product} 最终成型瞬间。

## Techniques

- **鲁布·戈德堡式过程替代 (Rube Goldberg Replacement)**：将常规制作步骤中枯燥的部分（如拿取原料）替换为不合常理但充满趣味的机械联动或玩具（如小火车运牛奶、秋千传杯子），通过超现实设定吸引眼球。（见镜头 3, 4）
- **由宏观到极微观的节奏压缩 (Macro to Micro Pacing)**：前半段使用中景和近景展现人物互动与环境机关，后半段突然切入一系列极特写（ECU）展示核心工艺，同时加快剪辑频率，形成张弛有度的视觉节奏。（见镜头 2, 4, 5, 6, 7）

## Structure of the reference

- Format: 16:9, 8.65 s, 7 shots — 快节奏，逐渐加速的特写蒙太奇，约48次剪辑/分钟
- Hook: 职场女性将公文包甩在吧台，引出咖啡师夸张的手势互动，迅速建立起喜剧动画的氛围。
- Beats: 开场设定 (Setup) → 夸张互动 (Interaction) → 趣味机械联动 (Rube Goldberg sequence) → 高燃特写蒙太奇 (Process montage) → 成品展示 (Payoff)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–1.2 | MCU | slight push in | open | 交代故事发生的场景、人物及其急切的情绪状态。 |
| 2 | 1.2–1.7 | MCU | static | cut | 展示角色互动，定调轻松幽默的动画喜剧风格。 |
| 3 | 1.7–4.0 | MS | slight pan | cut | 引入超现实的趣味元素，打破常规制作流程的枯燥感。 |
| 4 | 4.0–6.0 | MS | pan | cut | 进一步强化童话与趣味感，同时用玩具替代常规物料运输，增加视觉奇观。 |
| 5 | 6.0–6.7 | ECU | static | cut | 进入快节奏的工序特写，展现专业度与工艺细节。 |
| 6 | 6.7–7.2 | ECU | static | cut | 接续上一镜头的动作，加速视觉节奏，带来感官刺激。 |
| 7 | 7.2–8.7 | CU | static | cut | 作为整个复杂过程的完美收尾（Payoff），给予观众视觉满足感。 |

## Prompt templates

### Setup & Interaction

```text
3D animated movie style, {characters} interacting enthusiastically in a {setting}, warm cinematic lighting, highly detailed.
```

### Whimsical Mechanism

```text
3D animated movie style, a Rube Goldberg mechanism featuring {whimsical_elements} in motion, assisting in the creation of {product}, {setting} in the background.
```

### Process ECU

```text
3D animated movie style, extreme close-up of {process_detail_action} for making {product}, highly textured, dramatic lighting.
```

### Payoff

```text
3D animated movie style, close up, perfectly crafted {product} being completed, satisfying visual, beautifully lit.
```

## QA checklist

- 整体视觉风格是否统一为高质量的3D动画质感？
- 是否包含了至少一个不合常理但充满趣味的机械联动或玩具元素？
- 后半段是否成功切入了极特写镜头来展示工艺细节？
- 剪辑节奏是否呈现出由缓到急的加速感？

## Pitfalls

- 特写镜头缺乏材质细节，导致工艺过程看起来像廉价塑料。
- 趣味机关的设计过于杂乱，让人看不懂它在制作过程中的作用。
- 缺乏人类角色的初始互动，导致视频直接进入机械运转，缺乏情感铺垫。

## Likely tools

Midjourney v6, Kling, Runway Gen-2 — 极大概率是先使用 Midjourney (Niji 6或v6) 生成风格高度一致的皮克斯风3D动画关键帧，然后导入 Kling 或 Runway 进行图生视频，最后在剪辑软件（如CapCut/Premiere）中根据音乐节奏紧凑拼接。 (confidence: medium)

## Open questions

- 原片无音轨，以上声音设计完全基于画面内容的推测。
- 确切使用的图生视频模型（Kling, Runway或其它）无法100%确认，但3D一致性表现极好。
- 不确定小火车和线绳杯子的动态是一次生成的，还是通过控制笔刷/图层蒙版分区域生成的。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
