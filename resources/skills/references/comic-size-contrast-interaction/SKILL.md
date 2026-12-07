---
name: comic-size-contrast-interaction
description: "生成具有强烈体型反差的两个角色进行幽默互动的2D动画单镜头。适用于喜剧短片或角色反差萌展示。"
---

# 骑士挠龙痒痒喜剧动画

通过2D动画风格和强烈的体型反差，展现了一个幽默的单镜头角色互动场景。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要表现搞笑角色互动时
- 制造体型反差带来的喜剧效果时

## Inputs

- 大型角色描述
- 小型角色描述
- 搞笑互动动作
- 场景背景

## Workflow

1. 设定大小角色及搞笑道具/动作
2. 生成包含两者的2D起始帧
3. 使用视频模型让小角色对大角色执行动作
4. 确保大角色产生夸张的喜剧反馈

## Techniques

- **体型反差互动生成**：在提示词中同时明确大体型主体（giant）和小体型主体（tiny），并赋予它们一个打破常规的互动动作（如挠痒痒），以制造喜剧冲突。（见镜头 1）
- **复古2D动画风格控制**：使用'Studio Ghibli style'、'2D retro animation'等词汇锁定画风，确保视频生成时维持平直的光影和清晰的边缘线。（见镜头 1）

## Structure of the reference

- Format: 16:9, 10.03 s, 1 shots — 一镜到底无剪辑
- Hook: 庞大凶猛的巨龙与手持羽毛的小骑士形成极具喜感的体型对比。
- Beats: 体型对比展示 → 小骑士靠近 → 羽毛挠痒 → 巨龙大笑反应

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–10.0 | WS | static | open | 完整展示两个角色的互动过程及戏剧性的夸张反应。 |

## Prompt templates

### image_generation

```text
Studio Ghibli style, 2D retro animation. A giant {large_character} sits in a {setting}. A tiny {small_character} stands before it, holding a {prop}. Wide shot.
```

### video_generation

```text
The tiny {small_character} uses the {prop} to {action} the giant {large_character}. The giant {large_character} reacts by {exaggerated_reaction}. Smooth 2D animation.
```

## QA checklist

- 两角色体型比例是否悬殊
- 互动动作是否发生且清晰
- 大角色的反馈动作是否夸张生动
- 2D手绘风格是否保持稳定

## Pitfalls

- 视频化过程中角色发生融合或变形
- 大角色没有明显反馈导致互动失效
- 2D风格向3D渲染偏移

## Likely tools

Midjourney, Seedance — 大概率先用图像模型生成极具反差的初始帧图，再导入Seedance使用图生视频功能，配以具体的动作指令（tickle, laugh）生成连续动态。 (confidence: high)

## Open questions

- 是否完全由文生视频一次性生成，还是采用了图生视频工作流。
- Seedance模型中控制局部动作（如仅小骑士移动和巨龙大笑）的具体参数权重。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
