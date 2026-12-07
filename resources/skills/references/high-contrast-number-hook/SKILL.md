---
name: high-contrast-number-hook
description: "创建一个具有强烈视觉反差的短视频钩子。先用暗调人物口播交代背景，随后快速硬切至高饱和纯色背景，用极简粗体字逐段揭晓令人震惊的数字或结果，制造认知冲击。"
---

# 极简反差数字钩子

用暗调人物口播与高饱和纯色背景的极简数字形成强烈视觉反差，制造认知冲击。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要展示惊人收益、成本或时间数据的商业Vlog
- 想要在前3秒迅速抓住用户眼球的干货分享视频

## Inputs

- 悬念铺垫文案
- 核心冲击数据（分段揭晓）
- 口播人物特征

## Workflow

1. 生成带有暗调光影（Low-key）的人物口播镜头。
2. 生成或创建多张高饱和纯色背景（如白、黄、红）。
3. 在口播画面中央添加高频弹出的字幕词组。
4. 在悬念节点硬切至纯色背景，配合文案节奏，逐个字符递进显示核心数据，并变换背景/文字颜色。

## Techniques

- **极简反差转场**：在实拍/复杂生成的口播画面后，直接硬切至纯色背景加极简文字的画面，利用画面信息量的骤降吸引注意力。（见镜头 1, 2）
- **递进式数字闪现**：不一次性放出完整数字，而是通过短促的镜头（如0.7秒）逐个数字/符号递进展示（如先出“$3,”，再出“$3,7”），并配合背景与文字颜色的突变。（见镜头 2, 3）

## Structure of the reference

- Format: 9:16, 6.56 s, 3 shots — 极快，文字驱动的闪现剪辑，约25切/分钟
- Hook: 前3秒暗调口播叠加高频弹出的核心关键词，迅速交代背景并拉满悬念。
- Beats: 背景铺垫 (人物口播) → 悬念引入 (极简画面) → 数字冲击 (变色递进)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–4.8 | MCU | static | open | 建立人设与场景，交代背景信息并引出悬念。 |
| 2 | 4.8–5.6 | ECU | static | cut | 画风突变，用极简画面制造视觉断层，开始揭晓数字。 |
| 3 | 5.6–6.6 | ECU | static | cut | 通过强烈的色彩碰撞和递进的数字，完成视觉与心理的双重冲击。 |

## Prompt templates

### low_key_spokesperson

```text
MCU of {character_description} in a dark room, low key lighting, holding a small microphone, speaking directly to camera, cinematic shadow, highly detailed, 9:16.
```

## QA checklist

- 口播画面与纯色背景的明暗/色彩反差是否足够强烈？
- 文字弹出频率是否足够快（每词/每数字停留不超过1秒）？
- 文字是否居中且足够粗大？

## Pitfalls

- 纯色背景停留时间过长，导致节奏拖沓
- 字体过细或颜色对比度不足，影响阅读冲击力

## Likely tools

Midjourney, Runway Gen-2, CapCut — AI生成暗调人物口播视频 -> 导入剪辑软件 -> 添加纯色背景素材 -> 配合配音节奏添加居中粗体文字及变色效果。 (confidence: high)

## Open questions

- 原视频的具体AI视频生成模型（人物口型是否精准同步）
- 具体的音效设计细节（由于音频无法听清）


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
