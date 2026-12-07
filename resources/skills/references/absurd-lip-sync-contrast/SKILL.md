---
name: absurd-lip-sync-contrast
description: "生成具有强烈戏剧反差的口型驱动视频。适用于用户希望利用“一本正经地胡说八道”来制作搞笑meme或讽刺内容的场景。"
---

# 影视级名人荒诞口型驱动

通过影视级名人特写与荒诞无厘头台词的结合，利用AI口型驱动制造强烈的戏剧反差。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想做一个搞笑的反差meme视频
- 让严肃人物说网络热梗

## Inputs

- 人物设定
- 情绪递进
- 荒诞台词

## Workflow

1. 根据{人物设定}和{情绪递进}，构建3个高质量面部特写提示词。
2. 为每张特写分配一句{荒诞台词}。
3. 指导用户用AI绘画生成底图，并用TTS和口型驱动工具生成视频。
4. 提示用户在剪辑中拼接并添加居中大字幕。

## Techniques

- **严肃画面的荒诞口型驱动**：1. 生成情绪饱满（严肃、悲伤、疯狂）的人物特写静图。2. 编写与画面情绪极度不符的无厘头台词。3. 使用TTS生成匹配情绪的语音。4. 用口型驱动工具让静图开口说话。5. 画面中央叠加大字幕强化梗的效果。（见镜头 1, 2, 3）

## Structure of the reference

- Format: 16:9, 9.87 s, 3 shots — 平缓，依赖台词节奏，约18剪辑/分钟
- Hook: 严肃凝视镜头配合“AI将取代所有工作”的字幕，建立以假乱真的严肃议题基调。
- Beats: 严肃陈述 (铺垫) → 荒诞转折 (反差) → 疯狂爆发 (高潮)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–2.5 | CU | static | open | 建立严肃氛围并引入话题。 |
| 2 | 2.5–6.0 | CU | static | cut | 利用悲情演技与荒诞台词制造反差喜剧效果。 |
| 3 | 6.0–9.9 | CU | static | cut | 将情绪推向癫狂的最高潮，强化荒诞感。 |

## Prompt templates

### 电影级情绪特写

```text
Cinematic extreme close-up of a {character_type}, exhibiting a {emotion} expression, highly detailed face, dramatic lighting, shallow depth of field, 8k, photorealistic.
```

## QA checklist

- 人物面部是否占据画面主体？
- 画面情绪是否饱满且具电影感？
- 台词与画面情绪是否形成强烈反差？

## Pitfalls

- 人物面部过小导致口型驱动效果不佳。
- 台词不够荒诞，缺乏戏剧反差感。

## Likely tools

Midjourney, Hedra, CapCut — Midjourney生成高质量特写 -> TTS生成语音 -> Hedra/HeyGen进行图生视频口型驱动 -> 剪辑软件添加居中字幕。 (confidence: high)

## Open questions

- 原视频的具体TTS音色
- 具体使用的口型驱动大模型（如Hedra, HeyGen或SadTalker）
- 字幕中的拼写错误（如avecade stoast）是刻意设计的梗还是AI生成的幻觉


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
