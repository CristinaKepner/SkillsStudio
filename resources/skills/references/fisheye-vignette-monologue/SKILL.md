---
name: fisheye-vignette-monologue
description: "应用高位鱼眼镜头与圆形暗角效果，创建具有街头前卫风格的口播镜头，打破常规平视镜头的单调感。"
---

# 街头鱼眼口播包装

利用夸张的高位鱼眼透视和圆形暗角，将枯燥的单人口播转化为极具街头张力的个性画面。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作个性化口播
- 表现街头或叛逆风格

## Inputs

- subject_description
- background_environment

## Workflow

1. 将鱼眼镜头和高位俯视加入构图指令。
2. 添加圆形暗角以增强窥视感。
3. 描述人物抬头看镜头的姿态。

## Techniques

- **鱼眼暗角构图法**：1. 提示词加入'fisheye lens'和'circular black vignette'。2. 指定视角为'high-angle'和'looking up at camera'。3. 选择有纵深感的街头背景。（见镜头 1）

## Structure of the reference

- Format: 9:16, 9.76 s, 1 shots — 平缓的单镜头长播
- Hook: 夸张的鱼眼畸变和黑圈暗角瞬间建立起强烈的街头主观视角。
- Beats: 风格化视角呈现 → 主体口播互动

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 6.3–16.1 | WS | static | open | 提供风格化和沉浸感的主视角，使常规口播生动有趣。 |

## Prompt templates

### fisheye_base

```text
Extreme high-angle fisheye lens shot, heavy circular black vignette, {subject_description} standing in {background_environment}, looking up directly at the camera, talking and gesturing, edgy urban photography style.
```

## QA checklist

- 是否有黑圈暗角？
- 是否呈现鱼眼球形畸变？
- 是否为高机位俯视？

## Pitfalls

- 暗角过大遮挡主体
- 面部过度变形

## Likely tools

Midjourney, Runway Gen-2 — Midjourney生成带鱼眼暗角的关键帧 -> 图生视频工具生成微动 -> 剪辑软件添加动态字幕。 (confidence: medium)

## Open questions

- 具体的嘴型同步工具（可能使用了HeyGen等数字人工具）
- 原声配乐风格


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
