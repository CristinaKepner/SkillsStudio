---
name: fpv-drone-traverse
description: "生成具有强烈速度感和空间落差的FPV穿越机第一视角视频。适用于需要展现极限运动、宏大地貌或制造震撼开场视觉的场景。"
---

# FPV穿越机地貌视效飞行

模拟FPV穿越机极速俯冲与窄缝穿梭，制造强烈的空间落差与视觉释放感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 用户要求极速飞行的第一视角
- 需要展现从高到低或从窄到宽的强烈地貌反差
- 需要极限运动感的开场镜头

## Inputs

- 起点场景描述 (如: 摩天大楼顶部/火山口)
- 途经的狭窄或贴地路径 (如: 街道/树冠/峡谷裂缝)
- 终点豁然开朗的场景 (如: 大海/广阔平原)

## Workflow

1. 构建包含起点、路径和终点的线性空间序列。
2. 将序列填入FPV运镜提示词模板。
3. 确保提示词包含动作修饰语：diving down, flying extremely fast, emerging into。

## Techniques

- **巨物落差俯冲 (FPV Dive)**：使用图生视频，首尾帧设置极大的海拔落差。提示词中强调'FPV drone dive'、'extreme speed'和'dynamic motion blur'。（见镜头 1）
- **穿缝空间反差 (Gap Shooting Effect)**：在提示词中人为制造空间阻断感。描述依次为：开局场景 -> 通过狭窄通道(narrow gap/crevice) -> 骤然进入广阔场景(suddenly emerging into a vast/wide open space)。（见镜头 2）

## Structure of the reference

- Format: 16:9, 19.5 s, 2 shots — 极快，无剪辑点的沉浸式长镜头节奏
- Hook: 起点即是万丈悬崖与瀑布，直接极速俯冲瞬间拉满视觉张力。
- Beats: 高空俯冲 → 贴地巡航 → 极限穿缝 → 豁然开朗开阔全景

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 4.0–15.5 | EWS | 极速向下推进倾冲 (FPV Dive) | open | 建立宏大空间尺度与极强的速度感。 |
| 2 | 16.0–24.0 | WS to CU to EWS | 极速向前推进 | cut | 利用狭窄到开阔的空间突变，制造压抑后释放的强烈心理反差。 |

## Prompt templates

### FPV俯冲与穿缝

```text
FPV drone footage, ultra-wide angle, dynamic motion blur. Starting by diving down {start_high_point}, then flying extremely fast and low along {ground_pathway}, narrowly shooting through a tight {narrow_gap}, and suddenly emerging into a vast, breathtaking view of {wide_open_end_scene}.
```

## QA checklist

- 画面是否具有明显的广角畸变和速度感？
- 是否成功表现了明显的空间高度下降或穿梭狭窄空间的动作？
- 背景和前景是否出现严重的扭曲或穿模现象？

## Pitfalls

- 运镜过于缓慢，变成了普通航拍机而非穿越机。
- AI在穿越狭窄缝隙时容易将两边的物体错误融合（穿模）。
- 由于运动速度过快，导致画面完全糊掉丢失细节。

## Likely tools

Kling, Runway Gen-3 Alpha — 文本/图像到视频生成模型，使用包含强空间结构（高山、裂缝）的起始图像作为参考，配合特定FPV运镜提示词。 (confidence: medium)

## Open questions

- 原视频的具体生成模型（Seedance可能是平台名而非底层模型）。
- 是否使用了关键帧插值或多次生成拼接来完成长距离的穿梭逻辑。


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
