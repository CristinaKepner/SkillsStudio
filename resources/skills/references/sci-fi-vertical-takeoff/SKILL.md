---
name: sci-fi-vertical-takeoff
description: "生成一段包含机械启动细节特写，并以极速拉远的仰视长镜头展现载具垂直升空融入宏大背景的视觉奇观序列。"
---

# 科幻飞行器升空长镜头

通过局部特写铺垫配合极速拉远的仰视长镜头，展现科幻载具升空并融入宏大场景的视觉奇观。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 用户需要展现科幻载具起飞
- 需要体现从小尺度到巨大尺度的强烈空间对比
- 制作赛博朋克或太空歌剧风格的预告片

## Inputs

- 载具描述 (例如：银色悬浮跑车)
- 宏大背景描述 (例如：赛博朋克城市与巨大满月)

## Workflow

1. 使用图像模型生成载具的三个局部特写静帧（排气、舱门、引擎发光）。
2. 生成一张仰视视角的载具起飞广角静帧，背景包含{宏大背景描述}。
3. 使用视频模型，将特写静帧生成无明显镜头运动的微动视频。
4. 使用视频模型，对广角静帧施加强烈的'拉远(Zoom Out)'与'上仰(Tilt Up)'参数，生成载具升空的长镜头。
5. 按顺序剪辑：连续快剪三个特写镜头，最后接入拉远长镜头。

## Techniques

- **极速拉远仰视长镜头**：在AI视频生成工具中，使用强烈的'Zoom Out'与'Tilt Up'运镜参数。提示词需包含前景主体（升空）与宏大背景（巨月/巨构），通过拉远将视觉焦点从主体转移到场景尺度。（见镜头 4, 5, 6）
- **启动细节蒙太奇**：在展现高潮大动作前，生成3-4个局部特写（如齿轮、指示灯、排气管）。保持机位固定，仅让局部发生动作或光影变化，然后快速剪辑在一起。（见镜头 1, 2, 3）

## Structure of the reference

- Format: 16:9, 8.42 s, 6 shots — 快节奏，充满动感，约43剪/分钟
- Hook: 连续的机械细节特写（排气管、车门、引擎）快速建立科幻硬核感与期待。
- Beats: 细节铺垫 → 引擎点火 → 垂直起飞 → 极速拉远揭示宏大环境

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 3.8–4.8 | CU | static | open | 建立机械质感，铺垫启动状态。 |
| 2 | 4.8–5.8 | MCU | static | cut | 展示载具变形，推进启动序列。 |
| 3 | 5.8–6.9 | CU | static | cut | 点火暗示，将情绪推向起飞高潮。 |
| 4 | 6.9–11.2 | WS | pull out, tilt | cut | 展现起飞全貌与城市尺度，形成强烈视觉冲击。 |
| 5 | 11.2–11.8 | EWS | pull out | cut | 进一步夸张拉远速度，强化空间深邃感。 |
| 6 | 11.8–12.2 | EWS | pull out | cut | 完成尺度揭示，视觉收尾。 |

## Prompt templates

### detail_shot

```text
Extreme close up of {载具描述}, mechanical details activating, glowing lights, cinematic sci-fi lighting, blurred background.
```

### takeoff_long_shot

```text
Low angle wide shot, {载具描述} taking off vertically. Camera rapidly pulls back and tilts up to reveal {宏大背景描述}. Epic sense of scale, cinematic lighting.
```

## QA checklist

- 是否包含至少两个局部细节的特写铺垫？
- 主镜头是否实现了明显的向后拉远和向上仰视的运动？
- 最终画面是否呈现了主体与巨大背景的强烈比例对比？

## Pitfalls

- 拉远速度太慢，导致缺乏视觉冲击力。
- 背景不够宏大，拉远后画面显得空洞。

## Likely tools

Midjourney, Seedance — Midjourney生成不同景别与阶段的车辆静帧 -> 导入Seedance (或类似高动态视频模型如Runway/Kling) 添加强烈运镜与动作 -> 剪辑软件中进行快剪拼接。 (confidence: high)

## Open questions

- 原视频是否包含隐藏的多次生成拼接以延长拉远镜头（Shot 4, 5, 6可能是同一次生成的不同片段，也可能是多次Seedance生成接力）。
- 音频设计细节未知。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
