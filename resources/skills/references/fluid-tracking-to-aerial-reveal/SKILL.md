---
name: fluid-tracking-to-aerial-reveal
description: "生成一个复合长镜头：首先在狭窄空间内流动跟拍主角奔跑，随后在主角抵达目标点时，镜头迅速拔高升空，揭示出极具史诗感的高空俯瞰全景。当用户希望展现从个人视角的极度危机/压迫感到宏大世界观的剧烈反转时触发此技能。"
---

# 战场沉浸式跟拍与全景升格运镜

通过动态多视角长镜头跟拍与大幅度的相机空间拉升，营造出强烈的战场沉浸感与史诗感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想展现角色穿梭于危险中，最后揭示出整个庞大的世界
- 需要一个从微观动作到宏大场景无缝衔接的运镜
- 制作具有大片质感、极具情感爆发力的人物逃生/出场视频结尾

## Inputs

- 主角特征
- 狭窄奔跑环境
- 动作锚点/终点目标
- 宏大俯瞰全景

## Workflow

1. 引导用户详细描述主角的外观、狭窄的起始环境，以及最终要揭示的宏大全景。
2. 将生成分为两部分镜头提示词：第一部分专注于狭窄空间内的流动跟拍（前拉至背跟）；第二部分专注于动作锚点到极速升空的视角变化（Crane up / Aerial reveal）。
3. 建议用户采用具备高级运镜能力的AI视频模型，并在可能的情况下使用垫图以确保主体的连贯性。

## Techniques

- **多视角流动转换长镜头**：在AI生成提示词中明确指定机位的高速移动和空间流动转换（如从前方后拉变为后方跟拍），结合极具动态的起始帧，促使视频生成模型在单次生成中完成复杂的空间变换。（见镜头 1）
- **微观到宏观的升空全景揭示 (Crane up reveal)**：设定一个动作锚点（如钟楼），在Prompt中描述“到达锚点后，镜头迅速拉高升空（crane up, aerial view, zoom out rapidly）”，借由垂直Z轴的剧烈运动，无缝展现出原本在画外的宏大场景（如庞大的军队阵列）。（见镜头 2）

## Structure of the reference

- Format: 16:9, 13.8 s, 2 shots — 长镜头调度，节奏紧凑且动作连贯
- Hook: 镜头在狭窄的战壕内高速后退，士兵迎面冲来，瞬间将观众拉入战场中心。
- Beats: 战壕突围 → 多视角流转跟拍 → 冲向目标 → 升空全景揭示

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.5–7.2 | MS to WS | pull out, orbit, push in | open | 建立极度紧张的战场氛围，展现主角的突围过程与空间沉浸感。 |
| 2 | 8.0–15.1 | MS to EWS | tracking, crane up, pull out | cut | 将视点从个体动作瞬间拉升至宏大叙事，通过空间的剧烈变化揭示史诗级的战场全貌。 |

## Prompt templates

### 流动跟拍 (Fluid Tracking)

```text
Cinematic high-speed tracking shot. {主角特征} runs through a {狭窄奔跑环境}. The camera starts by pulling out in front of them, then fluidly orbits to follow them from behind. Dynamic motion, intense atmosphere, highly detailed.
```

### 升空揭示 (Aerial Reveal)

```text
Cinematic composite long take. {主角特征} arrives at {动作锚点/终点目标}. The camera smoothly and rapidly cranes up and pulls back high into the sky, transitioning into an extreme wide aerial shot, revealing a massive {宏大俯瞰全景}. Epic scale, dramatic lighting, highly detailed.
```

## QA checklist

- 第一段镜头是否成功实现了视角的流动转换并保持对主角的跟随？
- 第二段镜头是否实现了Z轴上的剧烈升空拉远？
- 最终的全景画面是否展示出了预期的宏大规模和视觉震撼力？

## Pitfalls

- AI视频模型在复杂的视角流转过程中可能会导致主角形体扭曲或服装突变。
- 升空拉远过程可能会缺乏空间连续性，导致像生硬的跳切而不是平滑的运镜。
- 高速运动模糊可能导致背景细节被完全吞没，生成时需注意保持足够的光线反差。

## Likely tools

Midjourney, Runway Gen-3 Alpha — 通常先使用Midjourney生成极具质感的起幅关键帧，随后代入具备强动态运镜能力的视频模型（如Gen-3或Kling），通过文字指令强制拉伸空间。 (confidence: medium)

## Open questions

- 具体使用了哪一款文生视频模型（例如是否是Kling的高级运镜，或是Runway Gen-3）
- 原作者是否在长镜头之间使用了首尾帧控制插帧生成，以保证环境完全一致
- 是否有后期软件进行了速度斜坡（Speed Ramp）处理以增强运镜的冲击力


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
