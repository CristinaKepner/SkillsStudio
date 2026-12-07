---
name: retro-split-screen-trailer
description: "生成80年代复古分屏预告片。适用于怀旧混剪或视频模型效果对比展示。"
---

# 复古80年代分屏预告片

通过上下分屏与高饱和霓虹色彩，结合静态标题与动态角色蒙太奇，重现80年代电视预告片质感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作怀旧风格视频
- 视频生成模型效果对比
- 复古预告片

## Inputs

- 顶部标题文本
- 底部主体描述
- 动作与场景描述

## Workflow

1. 生成顶部静态霓虹标题图像
2. 生成底部角色连贯动作的多个视频片段
3. 在视频编辑器中将两者上下拼接
4. 添加VHS复古滤镜与分割线文字

## Techniques

- **上下分屏对比蒙太奇**：在剪辑软件中创建1:1或4:5画布，上半部分放置静态标题图像或视频，下半部分放置动作蒙太奇视频，中间用黑线或文字分割。（见镜头 1, 2）
- **合成波复古视觉风格化**：在提示词中大量使用80s synthwave, neon colors, retro wave等关键词，后期叠加VHS噪点滤镜与色差特效。（见镜头 1, 2）

## Structure of the reference

- Format: 8:9, 13.17 s, 2 shots — 中等
- Hook: 强烈的霓虹撞色与夸张的80年代角色造型在分屏中瞬间吸睛。
- Beats: 静态标题展示 → 角色动作蒙太奇 → 霓虹场景定格收尾

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 12.0–19.2 | CU | static | open | 建立复古氛围并介绍主要角色。 |
| 2 | 24.0–30.0 | MCU | pull out | cut | 情绪推向高潮，定格信息完成预告呼吁。 |

## Prompt templates

### title_card

```text
80s synthwave neon title reading '{title}', retro grid background, vibrant colors
```

### character_video

```text
1980s retro style {subject} doing {action} at {location}, vibrant neon lighting, cinematic, VHS aesthetic
```

## QA checklist

- 上下屏幕严格居中对齐
- 色彩具备霓虹高饱和度特征
- 具有明显的80年代年代感

## Pitfalls

- 分屏边界模糊或比例失调
- 画面过于现代清晰，缺少复古质感

## Likely tools

Midjourney, Sora, Seedance — 文生图制作顶部标题与底部角色首帧 -> 图生视频生成具体动作 -> CapCut中进行上下分屏拼接与文字叠加 (confidence: high)

## Open questions

- 具体使用的背景音乐类型
- 下半屏的蒙太奇是单次生成包含转场，还是后期剪辑拼接而成


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
