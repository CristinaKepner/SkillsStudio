---
name: stadium-milestone-celebration
description: "生成将个人成就放大为体育场级别狂欢的一镜到底视频。适用于粉丝里程碑、重大发布。通过图生视频让夸张的文字封面自然过渡到全场舞蹈。"
---

# 体育场里程碑庆典

通过科幻伴舞和万人体育场背景，打造极具视觉冲击力的一镜到底里程碑庆祝视频。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 庆祝粉丝数量突破
- 产品发布战报
- 需要强视觉冲击力的里程碑纪念

## Inputs

- 主角描述 (subject_description)
- 成就文字 (milestone_text)
- 伴舞风格 (dancer_style)

## Workflow

1. 生成首帧：生成含 {主角描述}、{伴舞风格} 及巨大3D {成就文字} 的体育场图片。
2. 视频生成：以上图为首帧，设置镜头拉远(Pull out)，提示人物欢呼跳舞。
3. 后期合成：配上EDM音乐和欢呼声，叠加固定的直播UI贴纸。

## Techniques

- **图生视频初始帧文字消融法**：用AI画图工具生成带巨大3D文字的封面作为首帧。导入视频模型生成运动镜头。由于AI无法在大幅运动中维持文字，文字会在镜头拉远时自然消融，形成“打破标题进入场景”的错觉。（见镜头 1）
- **伪直播UI包装**：在剪辑软件中叠加固定的“LIVE”角标和底部信息条，增加视频的专业感与真实感，同时分散对AI生成瑕疵的注意力。（见镜头 1）

## Structure of the reference

- Format: 16:9, 10.04 s, 1 shots — 一镜到底，无剪辑
- Hook: 巨大的金色3D成就文字结合赛博朋克风伴舞，瞬间抓住眼球。
- Beats: 展示成就 (文字+人物特写) → 动作展开 (欢呼与后退) → 全景狂欢 (舞台舞蹈)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–10.0 | MS变WS | 向后拉出 | open | 用连续夸张的动作和宏大场景，将个人成就放大为全场狂欢的视觉盛宴。 |

## Prompt templates

### 首帧图像

```text
A {subject_description} standing on a massive stadium stage, flanked by two {dancer_style} backup dancers. Huge 3D golden text '{milestone_text}' floating in front. Cheering audience, neon stage lights, lasers, cinematic --ar 16:9
```

### 动态视频

```text
Camera pulls out. The characters raise their arms in celebration and perform a synchronized dance. Festive confetti falls. The massive audience cheers enthusiastically.
```

## QA checklist

- 起始帧是否清晰展示了成就文字？
- 视频是否成功执行了镜头拉远和动作展开？
- 后期UI是否增强了现场直播感？

## Pitfalls

- 文字消融可能过于扭曲，需调整运动幅度或截取精华片段。
- 三人同步舞蹈较难生成，可能需要多次抽卡。

## Likely tools

Midjourney, Kling / Runway Gen-3, CapCut — Midjourney生成含3D文字的首帧大图 -> 图生视频模型拉远镜头并生成舞蹈动作 -> CapCut添加直播UI和音效。 (confidence: high)

## Open questions

- 具体的音频轨道内容
- 生成该10秒连贯动作的具体AI视频模型版本


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
