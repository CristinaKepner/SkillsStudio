---
name: extreme-angle-emphasis-cut
description: "用于口播或信息传递类视频。通过在陈述常规信息时使用平视广角，在讲出核心观点时骤切至极低仰角特写，配合主题置景和空间排版，增强视觉冲击力。"
---

# 苹果花园叙事与极低视角转场

通过自然环境置景与极具冲击力的超低仰角镜头切换，配合动态排版强化口述信息的感染力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 想要强调视频核心金句时
- 口播视频需要增加视觉变化时
- 希望营造戏剧化叙事氛围时

## Inputs

- 主体描述
- 主题置景物品
- 核心强调词

## Workflow

1. 生成场景A：包含大量{主题置景物品}的广角平视环境，人物在其中讲话。
2. 生成场景B：极低仰角（虫眼视角）的人物特写，背景为天空。
3. 剪辑时，在讲述核心理念的瞬间从场景A硬切至场景B。
4. 在画面留白处添加醒目的动态文字排版。

## Techniques

- **超低仰角视觉强调**：在平铺直叙的中远景讲解后，突然切换到极低仰角（虫眼视角）拍摄人物，利用视角反差强调关键词。（见镜头 2）
- **具象化环境置景**：在常规场景中大量散落特定物品（如苹果），打破日常感，营造隐喻氛围，增加视觉丰富度。（见镜头 1）
- **空间化动态排版**：将标题和字幕作为画面构图的一部分（如占据上半部分留白或天空），并根据语音节奏逐行出现。（见镜头 1, 2）

## Structure of the reference

- Format: 9:16, 7.8 s, 2 shots — 中等节奏，约15剪辑/分钟
- Hook: 画面主体盘腿坐在铺满落苹果的花园中，手持手机讲话，配合醒目大字标题吸引注意力。
- Beats: 环境与主体展示 → 极低视角视觉强调

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 40.0–45.3 | WS | static | open | 交代环境，建立叙事氛围，引出产品或核心概念。 |
| 2 | 45.3–47.8 | MCU | static | cut | 打破常规视角，制造视觉冲击，强调关键信息。 |

## Prompt templates

### wide_thematic_shot

```text
A wide shot of {subject_description} sitting in a {environment}, ground is heavily covered with scattered {thematic_items}, holding a phone like a mic, talking, cinematic, moody lighting
```

### extreme_low_angle

```text
Worm's-eye view, extreme low angle looking up at {subject_description} holding a phone and gesturing, background is clear bright sky, dramatic perspective
```

## QA checklist

- 是否包含一个平视广角镜头和一个极低仰角镜头？
- 广角镜头中是否有明显的主题置景物品散落？
- 文字排版是否融入了画面构图的留白处？

## Pitfalls

- 极低仰角镜头的人物面部容易变形或光线过暗
- 散落物品过于杂乱导致画面失去焦点
- 文字排版遮挡了人物面部表情

## Likely tools

Midjourney, Runway Gen-2, CapCut — 使用图生视频模型生成主体讲述片段（或实拍后AI风格化），随后在剪辑软件中添加动态排版文字。 (confidence: medium)

## Open questions

- 视频是完全AI生成还是实拍加AI特效
- 原视频的具体口播语音和背景音乐风格
- 动态文字是在AI生成阶段包含还是后期合成


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
