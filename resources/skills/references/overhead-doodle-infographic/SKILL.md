---
name: overhead-doodle-infographic
description: "使用俯拍视角和留白构图，结合动态手绘涂鸦，将口播的抽象概念具象化为空间图解。适用于需要列举要点的知识分享视频。"
---

# 俯拍草地留白与手绘涂鸦图解

利用俯拍视角的画面留白，结合动态手绘涂鸦和文字，将口播内容具象化为空间图解。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要列举多个并列要点时
- 想打破常规平视口播画面时
- 解释抽象框架或模型时

## Inputs

- 核心要点列表
- 背景环境设定（如草地、沙滩、纯色桌面）
- 人物外观

## Workflow

1. 生成带有上方大面积留白的俯拍人物视频基底。
2. 设计符合主题的手绘风逻辑框架图（如四象限、列表框）。
3. 根据口播节点，将要点文字与涂鸦边框在留白区依次弹出呈现。

## Techniques

- **俯拍留白构图**：将摄像机垂直向下拍摄，人物安排在画面中下部，上方保留纯净背景（如草地、桌面）用于承载信息。（见镜头 1, 2）
- **空间化手绘图解**：在后期软件中，将手绘风格的框线、箭头与文字结合，像贴纸一样放置在画面留白处，配合口播节奏逐个缩放入场。（见镜头 1, 2）

## Structure of the reference

- Format: 9:16, 11.4 s, 2 shots — 平缓，约11剪辑/分钟
- Hook: 非常规的草地俯卧视角，配合画面上方的大面积留白，迅速吸引观众注意力。
- Beats: 俯拍视角引入 → 手绘骨架搭建 → 核心要点逐个浮现

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 12.0–19.7 | MCU | static | open | 建立空间关系，利用留白引出核心主题框架。 |
| 2 | 19.7–23.4 | MCU | static | cut | 配合手势动作，逐一展示并强调四个核心要点。 |

## Prompt templates

### 俯拍底图生成

```text
Overhead shot, top-down angle, {subject} lying down on {background_surface}, looking at camera, leaving upper half of the frame empty, {lighting} lighting, photorealistic --ar 9:16
```

## QA checklist

- 主体是否位于画面下半部？
- 上方留白区域是否足够大且背景不杂乱？
- 涂鸦元素的出现节奏是否清晰有序？

## Pitfalls

- 背景纹理过于复杂导致文字难以辨认。
- 涂鸦元素过大或过多，挤占主体空间。
- 人物动作幅度过大移出安全区。

## Likely tools

Midjourney, Runway Gen-2, CapCut / After Effects — AI生成俯拍留白图像 -> 图生视频让人物产生微动或口型 -> 后期软件添加手绘图形与文字动效。 (confidence: high)

## Open questions

- 原始音频的具体内容与语速。
- 动效完全是后期添加，还是部分由AI视频模型原生生成（推测为后期）。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
