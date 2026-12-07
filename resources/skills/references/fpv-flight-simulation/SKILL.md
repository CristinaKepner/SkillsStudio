---
name: fpv-flight-simulation
description: "生成带有强烈沉浸感的第一人称（FPV）飞行或高速移动视频，适用于需要展现角色主观视角的冲刺、驾驶或飞行场景。"
---

# 第一人称沉浸式飞行运镜

通过第一人称视角（FPV）结合前景手持道具与高速推镜头，营造强烈的沉浸式飞行体验。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 用户要求第一人称视角的飞行
- 需要极强代入感的高速运动画面
- 表现骑乘、驾驶的主观镜头

## Inputs

- 载具或手持物 (vehicle_prop)
- 场景环境 (environment)
- 光影时间 (lighting)

## Workflow

1. 生成包含前景（双手与{vehicle_prop}）与深远背景（{environment}）的FPV起始帧。
2. 设定摄像机运动为向前快速推进（FPV俯冲或穿梭）。
3. 补充风速互动细节（如边缘发丝、飞舞灰尘）提升速度感。

## Techniques

- **第一人称(FPV)景深构图**：在画面下方居中放置主体的双手和控制物（保持相对静止），背景设定为具有丰富参照物（树木、峡谷）的大场景，通过前景与背景的相对运动差产生速度感。（见镜头 1）
- **动态细节强化速度感**：在提示词中加入“头发随风飘动”或“衣角飞舞”等环境互动细节，利用边缘元素的动态侧面烘托极速状态。（见镜头 1）

## Structure of the reference

- Format: 9:16, 5.13 s, 1 shots — 一镜到底，无剪辑
- Hook: FPV视角下双手紧握扫帚向前高速俯冲，瞬间建立女巫飞行的代入感。
- Beats: 平稳飞行建立视角 → 向下俯冲穿林增强速度感 → 发丝入画增添物理真实感

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 8.0–13.1 | WS | FPV push in, tilt down | open | 营造极强的飞行速度感与沉浸感。 |

## Prompt templates

### FPV 高速运动提示词

```text
FPV, first-person view, hands holding {vehicle_prop}, moving fast forward through {environment}, {lighting}, dynamic motion blur, extreme speed, wind blowing edge details.
```

## QA checklist

- 画面是否明显为第一人称视角？
- 前景的手和道具是否保持相对稳定？
- 背景是否有明显的后退产生的速度感？

## Pitfalls

- 前景物体变形或与背景融为一体
- 背景缺乏参照物（如光秃秃的天空）导致看不出速度感
- 运动幅度过小，失去飞行感

## Likely tools

Midjourney, Seedance — 先用Midjourney生成包含双手和道具的FPV静态底图，导入Seedance进行图生视频，加入向前推进和俯冲的运动提示词。 (confidence: high)

## Open questions

- 生成底图的具体模型版本
- 视频模型中是否使用了特定的局部运动笔刷来保持双手静止


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
