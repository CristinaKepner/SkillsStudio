---
name: spatial-tier-list-presentation
description: "创建一个三级视觉排行榜，演讲者在背景中通过手势与悬浮的图文进行空间互动。适用于高密度干货盘点和红黑榜。"
---

# 三级信息层级排布与手势互动

通过三级视觉信息图表覆盖在演讲者前方，配合空间手势引导视线，实现高密度信息的快速结构化输出。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 用户需要快速盘点或评价多个项目
- 用户想做红黑榜或优先级排序
- 干货信息量大，需要视觉辅助结构化

## Inputs

- 三级分类的标题（如：极好，一般，避雷）
- 每个分类下的项目名称及配图
- 对应的口播文案

## Workflow

1. 设计三层布局：将9:16画面纵向分为上中下三区，添加对应的分类标题。
2. 排版元素：在每个区域内平铺2-3个带文字标签的方形图片。
3. 指导拍摄：提示出镜者在讲解对应层级时，用手在相应高度（头顶/胸前/腰部）比划。
4. 合成：将排版好的图文作为前景层叠加在人物讲解视频上，根据口播节点切换图文内容。

## Techniques

- **空间UI分级排布 (Spatial Tiered Layout)**：将9:16画面纵向分为三等分。在每层添加醒目的分类标题（如：重要/一般/不重要），并在标题下方平铺2-3个带简短说明的方形配图。将此图文层置于人物视频上方。（见镜头 1, 2）
- **手势同步引导 (Gesture Sync)**：拍摄时，出镜者需预判后期图文的位置。在讲解对应层级时，双手在特定的空间高度（头顶、胸前、腰部）做出“框选”或“指向”动作，增强人机交互感。（见镜头 1, 2）

## Structure of the reference

- Format: 9:16, 7.67 s, 2 shots — 平缓，信息密度高，约15剪/分钟
- Hook: 真人出镜直接抬手指向屏幕上方的“非常重要”区域，动作与视觉焦点瞬间结合，直接进入干货排行。
- Beats: 抛出第一组三级排行 (Hook) → 讲解第一组层级 → 跳剪切换第二组排行贴纸 → 讲解第二组层级

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.8 | MCU | static | open | 建立三级排行的视觉框架，并输出第一组干货。 |
| 2 | 3.8–7.7 | MCU | static | cut | 在不改变视觉框架的前提下，快速输出第二组干货信息。 |

## Prompt templates

### layout_prep

```text
Create a 9:16 layout with three vertical tiers. Top text: '{tier_1_name}', Middle text: '{tier_2_name}', Bottom text: '{tier_3_name}'. Under each text, place 2 {image_style} square icons with short labels.
```

## QA checklist

- 图文是否过度遮挡了人物面部？
- 人物手势的高度是否准确对应了图文的层级？
- 三层信息在手机屏幕上是否清晰易读？

## Pitfalls

- 单层塞入过多图片导致画面拥挤杂乱
- 人物动作幅度过大，手部穿透图文层破坏了空间感
- 背景光线过亮或过于复杂，干扰文字阅读

## Likely tools

CapCut, Photoshop/Canva (用于制作排版图) — 提前制作透明底的图文排版PNG -> 拍摄真人带预设手势的视频 -> 在剪辑软件中将图文作为画中画层叠加 -> 配合口播节奏用跳剪切换不同图文层。 (confidence: high)

## Open questions

- 具体的口播内容和语速
- 是否使用了提词器
- 配图的具体来源


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
