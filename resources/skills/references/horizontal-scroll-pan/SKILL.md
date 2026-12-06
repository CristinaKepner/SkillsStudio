---
name: horizontal-scroll-pan
description: "生成模拟传统画卷向右展开的长镜头，适用于展示连续的地理变迁、历史长河或并列场景的无缝过渡。"
---

# 国风长卷平移转场

通过模拟传统画卷向右平移展开的连续长镜头，实现不同场景的无缝过渡。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要表现时间流逝或空间转移
- 要求国风或连环画叙事
- 想要平滑无剪辑的场景过渡

## Inputs

- 起始场景描述
- 结束场景描述
- 艺术风格

## Workflow

1. 生成一张横纵比极大（如 32:9）的图像，融合起始和结束场景。
2. 应用向右的运镜效果（Pan Right）。
3. 确保画面平移速度均匀。

## Techniques

- **画卷平移长镜头**：1. 生成一张极宽的全景图（包含场景A到B的过渡）。2. 在视频生成工具中使用向右平移（Pan Right）控制，或在剪辑软件中对宽图打关键帧做位置移动。3. 叠加画轴滚动的转场特效。（见镜头 1）

## Structure of the reference

- Format: 16:9, 6 s, 1 shots — 缓慢的单镜头平移，无剪辑
- Hook: 画轴在屏幕中间向右滚动，像拉开卷轴一样揭开背后的青绿山水。
- Beats: 画轴展开 → 山水风景 → 丝路驼队

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 12.0–18.0 | WS | pan right | open | 展示地理环境的变迁和丝绸之路的意象。 |

## Prompt templates

### wide-panorama-generation

```text
A continuous ultra-wide horizontal illustration in {art_style} style. On the left: {start_scene}. Seamlessly transitioning to the right: {end_scene}. Consistent lighting and color palette.
```

## QA checklist

- 画面是否能连贯过渡且无明显接缝？
- 运镜是否平滑且方向正确？
- 艺术风格是否统一？

## Pitfalls

- 生成的宽图中间可能出现断层或风格突变。
- 平移速度过快导致画面模糊或看不清细节。

## Likely tools

Midjourney, Runway Gen-2, CapCut — 先用AI生成超宽比例的连贯长图，再输入视频大模型生成向右平移的动态，或直接在剪辑软件中做图片平移+遮罩动画。 (confidence: medium)

## Open questions

- 画轴滚动是3D渲染特效还是2D遮罩动画？
- 原视频是一次性生成的长视频还是多段拼接？


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
