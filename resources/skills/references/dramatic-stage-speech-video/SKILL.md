---
name: dramatic-stage-speech-video
description: "生成极具情绪张力的舞台演讲短片，用夸张特写和戏剧动作感染观众。"
---

# 夸张情绪舞台演讲

通过极致夸张的面部特写与极具戏剧张力的舞台动作，打造极具感染力的情绪类短片。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想做一个极其振奋人心的演讲视频
- 需要一个情绪爆发的舞台画面

## Inputs

- 主角特征描述
- 演讲主题

## Workflow

1. 生成情绪爆发特写。
2. 生成带背景文字的全景舞台镜头。
3. 生成主角戏剧动作的背影镜头。
4. 生成观众反馈镜头。
5. 组合并添加音效。

## Techniques

- **微距夸张情绪特写**：使用ECU结合仰拍，提示词强调特征（sweating, exaggerated），配合聚光灯凸显质感。（见镜头 1）
- **背影跪滑高潮塑造**：低机位跟随背影，描述连贯动作（sliding on knees, raising hands），结合逆光营造史诗感。（见镜头 3）

## Structure of the reference

- Format: 9:16, 14.6 s, 4 shots — 紧凑爆发，约16剪/分钟
- Hook: 极度夸张、满头大汗的面部微距特写直击视觉。
- Beats: 情绪爆发钩子 → 全景舞台展现 → 动作推向高潮 → 观众反馈收尾

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–4.7 | ECU | push in | open | 瞬间抓住眼球，传递极端情绪。 |
| 2 | 4.7–7.5 | WS | static | cut | 交代环境与舞台氛围。 |
| 3 | 8.0–13.7 | MS | push in | cut | 将戏剧张力推向最高潮。 |
| 4 | 13.7–15.1 | WS | pan | cut | 展示反馈，圆满收尾。 |

## Prompt templates

### 情绪特写

```text
ECU, low angle, sweating {subject} screaming passionately, exaggerated expression, spotlight.
```

### 高潮背影

```text
MS from behind, low angle, {subject} sliding on knees on stage towards audience, raising hands, dramatic backlighting.
```

## QA checklist

- 面部表情是否足够夸张？
- 舞台灯光是否具高反差？
- 是否有明显戏剧性肢体动作？

## Pitfalls

- 人物表情易崩坏
- 背影与正脸连贯性难控制

## Likely tools

Midjourney, Seedance, Runway Gen-2 — Midjourney生图 -> Seedance/Runway赋予夸张动态 -> CapCut剪辑。 (confidence: medium)

## Open questions

- 具体图生视频模型
- 背景大屏文字的精准生成方式
- 原始音频内容


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
