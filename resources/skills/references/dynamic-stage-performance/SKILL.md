---
name: dynamic-stage-performance
description: "运用镜头后拉、一秒变装和背景伴舞等视觉技巧，生成极具张力和节奏感的舞台唱跳视频。"
---

# 赛博舞台唱跳与一秒变装

通过特写后拉配合一秒变装，结合多机位快剪呈现极具张力的舞台唱跳。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想做一个女团唱跳视频
- 帮我生成一个舞台表演的炫酷视频
- 怎么做一秒变装的跳舞视频

## Inputs

- subject_description
- stage_style
- outfit_1
- outfit_2

## Workflow

1. 根据 {subject_description} 和 {outfit_1} 生成主体面部特写起幅。
2. 根据 {subject_description}, {outfit_2} 和 {stage_style} 生成包含伴舞的舞台中景。
3. 使用视频模型对特写图施加“zoom out”运镜，对全景图施加“dancing”动作提示词。
4. 在特写镜头后撤的过程中进行剪辑，接上全景画面，形成瞬间变装错觉。
5. 叠加彩纸飘落 (confetti) 和霓虹光效强化氛围。

## Techniques

- **特写后拉与无缝变装**：生成两段素材：无外套特写和带外套中景。在剪辑中，利用镜头后拉的过程，在音乐重音处硬切，形成瞬间穿上衣服的错觉。（见镜头 1）
- **多层次舞台氛围构建**：在提示词中加入伴舞 (backup dancers)、霓虹灯牌 (neon signs) 和飘落纸屑 (confetti falling)，丰富画面层次和表演张力。（见镜头 2, 3）

## Structure of the reference

- Format: 9:16, 11.8 s, 3 shots — 快速，约15剪/分钟
- Hook: 特写镜头直怼脸部，随后快速后撤并瞬间完成惊艳变装，紧抓眼球。
- Beats: hook (特写后拉) → reveal (瞬间变装与伴舞出现) → escalation (舞台热舞与纸屑特效)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–4.9 | CU | pull out | open | 利用高颜值特写留人，通过后拉与变装制造视觉惊喜。 |
| 2 | 4.9–7.3 | MS | static | cut | 切换视角，保持舞蹈的高能量与节奏感。 |
| 3 | 7.3–11.8 | MS | static | cut | 引入纸屑特效，将舞台氛围推向高潮。 |

## Prompt templates

### close_up_start

```text
Extreme close-up of {subject_description} wearing {outfit_1}, smiling, singing into a microphone, {stage_style} lighting, neon glow, high quality.
```

### wide_stage_dance

```text
Medium shot of {subject_description} wearing {outfit_2}, dancing energetically. Two backup dancers behind. {stage_style} background with neon signs, golden confetti falling, dynamic concert lighting, high quality.
```

## QA checklist

- 视频开头是否为面部特写？
- 是否有明显的镜头后拉动作？
- 是否成功实现了服装的瞬间切换？
- 背景是否有伴舞和舞台特效（如纸屑、霓虹灯）？

## Pitfalls

- 变装前后人物脸部特征不一致（需保持角色一致性）。
- 镜头后拉速度与剪辑点不匹配，导致变装穿帮。

## Likely tools

Midjourney, Seedance, CapCut — Midjourney生成基础角色图 -> Seedance图生视频并套用舞蹈/运镜模板 -> CapCut卡点剪辑完成变装与多机位切换。 (confidence: high)

## Open questions

- Seedance 中使用的具体舞蹈模板和控制参数。
- 变装过渡是否使用了特定的局部重绘或专属转场功能。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
