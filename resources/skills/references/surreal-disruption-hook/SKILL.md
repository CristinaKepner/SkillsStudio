---
name: surreal-disruption-hook
description: "构建一个起步平静但中途突发超现实物理破坏（如异物从天而降破坏家具）的视频钩子，伴随主角的夸张反应，用于打破观众预期并瞬间提升完播率。"
---

# 超现实物理破坏视觉钩子

通过瞬间的黑白风格闪现和突如其来的超现实物理破坏（武士刀劈开沙发），结合人物极其夸张的反应，打造极具视觉冲击力的视频开场。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 观众对传统平铺直叙的开场感到厌倦时
- 需要以幽默或夸张的方式引入一个'打破常规'的产品或概念时
- 想要展示AI视频模型处理物理交互和动态能力时

## Inputs

- 日常场景设置 (如：现代办公室)
- 主角外貌与初始状态 (如：穿西装的男人正在喝咖啡)
- 破坏性元素及落点 (如：一个巨大的铁砧砸碎了办公桌)

## Workflow

1. 生成Shot 1：提取主角或破坏性元素的局部，应用高对比度黑白滤镜，时长限制在0.5秒内。
2. 生成Shot 2-3：主角在{日常场景设置}中的中景，表现出{初始状态}，氛围平静。
3. 生成Shot 4 (核心)：全景镜头，{破坏性元素}突然击中{落点}，产生夸张的物理破坏效果（如碎片飞溅），主角惊慌逃开。
4. 生成Shot 5：主角面部的极度特写，呈现难以置信的夸张表情。
5. 将所有镜头导入剪辑，确保Shot 3到Shot 4的转折干脆利落，不留预警时间。

## Techniques

- **超现实物理破坏**：在视频中段的平静场景中，突然引入一个与当前环境完全不符的危险物体（如刀、巨石），并让它对环境造成可见的物理破坏（如碎裂、填充物飞溅）。这种反差极度吸引眼球。（见镜头 4）
- **情绪两极反转**：先通过中景展示主角无聊、沮丧或放松的低能量状态，随后紧接一个特写镜头展示其极度惊恐、夸张的高能量状态，利用反差制造戏剧张力。（见镜头 2, 3, 5）
- **极速视觉重置**：在视频前1秒内使用一种完全不同的视觉风格（如高反差黑白），然后再切回正常的彩色画面，利用视觉系统的重新适应过程强制观众停留。（见镜头 1, 2）

## Structure of the reference

- Format: 4:3, 7.92 s, 5 shots — 快节奏，情绪起伏剧烈，每分钟约27剪
- Hook: 开场不到1秒的粗颗粒黑白波普画面瞬间切入色彩鲜艳的现实，随后一把武士刀毫无预兆地从天而降刺穿沙发，棉絮飞溅，主角惊恐弹开。
- Beats: 风格化闪现 → 建立日常状态 → 突发超现实危机 → 夸张的震惊反应

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–0.6 | MCU | static | open | 以极其特殊的视觉质感在第一秒抓住观众眼球，制造悬念。 |
| 2 | 0.6–3.0 | MCU | static | cut | 迅速建立主角身份和场景，展示其被打断前的常态。 |
| 3 | 3.0–5.3 | MCU | static | cut | 进一步渲染平静放松的氛围，为接下来的惊吓做欲扬先抑的铺垫。 |
| 4 | 5.3–6.8 | WS | static | cut | 核心钩子，打破现实逻辑，创造强烈的视觉奇观和喜剧冲突。 |
| 5 | 6.8–7.9 | CU | static | cut | 放大破坏事件带来的情绪冲击，强化喜剧效果，留住观众。 |

## Prompt templates

### disruption_shot

```text
Wide shot, a {disruptive_element} suddenly crashes violently into a {target_object} in a {setting}, {debris_type} bursting and flying everywhere, a {subject_description} jumping away in extreme shock and panic.
```

### reaction_closeup

```text
Extreme close-up of a {subject_description}'s face, eyes wide open, mouth agape in absolute shock and disbelief, dynamic lighting.
```

## QA checklist

- 破坏发生前是否有足够的平静铺垫（哪怕只有1-2秒）？
- 破坏动作是否干脆且具备真实的物理反馈（如飞溅物）？
- 特写镜头的面部表情是否足够生动且具有感染力？

## Pitfalls

- 破坏发生前的铺垫过长，导致观众在惊喜出现前就已划走。
- 破坏元素的出现方式过于平淡，缺乏速度感和重量感。
- AI生成的物理破碎效果像是贴图，没有与环境产生真正的光影和几何交互。

## Likely tools

Higgsfield Katana (主要视频生成与动作控制), Midjourney (可能的背景海报或资产生成) — 根据画面左侧的'HIGGSFIELD KATANA'水印，这很可能完全是由Higgsfield的AI视频模型生成的。流程可能是：先通过文本提示生成各分镜视频，特别是针对刀刺沙发和人物弹起的物理动作进行重点控制，最后在后期软件中进行快剪、添加背景3D文字以及叠加UI水印。 (confidence: high)

## Open questions

- 虽然画面有HIGGSFIELD KATANA的水印，但无法确定诸如背景3D文字'que a IA vai'是模型原生生成的还是后期AE合成的。
- 具体的提示词技巧（特别是如何让AI精准生成棉花飞溅的物理效果）。
- 完整的音效设计，这通常是这类视效喜剧成功的隐藏关键。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
