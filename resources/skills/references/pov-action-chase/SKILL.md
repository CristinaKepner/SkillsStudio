---
name: pov-action-chase
description: "生成带有强烈第一人称代入感的追逐与突发动作视频。适用于动作片、逃生场景或需要建立紧张感的主观视角画面。"
---

# 第一人称视角汽车追逐与漂移

通过前景遮挡构建强烈的第一人称代入感，结合前车的突发漂移动作，营造电影级紧张氛围。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要展现第一人称视角的追逐戏码
- 强调前方目标的突发动作（如摔倒、漂移、爆炸）
- 构建沉浸式的叙事紧张感

## Inputs

- 环境背景 (Environment)
- 前景遮挡物 (Foreground Elements)
- 目标主体 (Subject)
- 突发动作及特效 (Action and Effects)

## Workflow

1. 调用图像大模型，利用前景遮挡公式生成景深分明的首帧图像。
2. 调用图生视频模型，传入首帧，编写强调摄像机前移与主体动作的提示词。
3. 检查生成的视频是否维持了第一人称视角，以及动作是否产生合理的环境互动（扬尘等）。

## Techniques

- **前景遮挡构图 (Foreground Framing)**：在图像生成阶段，明确提示加入前景元素（如仪表盘、后视镜、窗框）并将其虚化，强制确立第一人称视角（POV）。（见镜头 1）
- **物理环境互动 (Physical Interaction Prompting)**：在视频生成提示词中，不仅描述主体的动作（漂移/打转），还必须加入伴随的物理特效（如扬起沙尘、火花、水花），以增强动作的真实感和重量感。（见镜头 1）

## Structure of the reference

- Format: 16:9, 5.88 s, 1 shots — 缓慢，0剪辑/分钟
- Hook: 透过模糊的仪表盘，一辆复古旅行车在金色夕阳下的沙漠公路上疾驰。
- Beats: 第一人称视角跟随 → 前车突发漂移打转 → 扬起沙尘并定格

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–5.9 | WS | push in | open | 建立主角视角，通过前车的突发动作制造视觉冲击和悬念。 |

## Prompt templates

### 首帧图像生成

```text
POV shot from {viewer_position}, looking past highly blurred {foreground_elements}. A {subject} is moving ahead in {environment}. Cinematic lighting, shallow depth of field.
```

### 视频动态生成

```text
Camera moves forward dynamically. The {subject} suddenly {action}, creating {particle_effects}.
```

## QA checklist

- 前景是否保持稳定且适度虚化？
- 主体的突发动作是否流畅且幅度足够？
- 是否伴随了合理的环境粒子特效（如沙尘）？

## Pitfalls

- 未指定前景导致 POV 视角失效，变成普通的跟随镜头。
- 动作提示词过于平淡，导致模型只生成简单的位移而没有戏剧性的动作转折。
- 忽略了环境特效，导致动作显得轻飘且不真实。

## Likely tools

Midjourney, Runway Gen-3 Alpha, Luma Dream Machine — 先用 Midjourney 生成带前景虚化的 POV 视角静态图像，再导入图生视频大模型，输入明确的动作和物理特效提示词进行动态生成。 (confidence: medium)

## Open questions

- 具体的图生视频模型（Runway/Luma/Kling均有可能）。
- 原视频无声音，音效设计纯属推测。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
