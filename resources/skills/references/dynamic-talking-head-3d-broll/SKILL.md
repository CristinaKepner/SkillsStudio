---
name: dynamic-talking-head-3d-broll
description: "制作融合口播、夸张AI生成B-roll与空间3D环绕字幕的快节奏短视频，用于抓住观众眼球并解释复杂或枯燥概念。"
---

# 动态口播与3D空间字幕B-roll穿插

将绿幕口播与极具视觉冲击力的AI生成B-roll及空间环绕3D动态字幕交替剪辑，打造高完播率短视频。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 文案枯燥需要视觉刺激时
- 需要制作爆款解说类视频时
- 想通过视觉隐喻强化情绪时

## Inputs

- 解说文案
- 主讲人绿幕视频
- B-roll视觉隐喻描述

## Workflow

1. 处理主讲人素材，替换为质感虚拟演播室背景。
2. 依据描述生成具有视觉冲击力的B-roll视频片段。
3. 按文案节奏，将口播画面与B-roll素材高频跳切。
4. 在B-roll画面中合成具有Z轴深度的3D字幕，高亮核心词汇。

## Techniques

- **3D空间环绕字幕**：在AE中对视频进行3D摄像机反求，在Z轴不同深度放置文本层，使字幕穿插在人物与背景之间。（见镜头 3）
- **超现实隐喻B-roll**：提炼文案中的痛点或情绪，使用AI生成视觉上极其夸张（如灾难、巨物）的场景作为B-roll。（见镜头 3）

## Structure of the reference

- Format: 9:16, 6.66 s, 3 shots — 极快节奏，频繁的A/B-roll跳切，约27剪次/分钟。
- Hook: 镜头直接切入带有醒目红色粗体字的合同特写，迅速通过悬念抓取注意力。
- Beats: 细节特写隐喻 → 主讲人直视镜头陈述 → 超现实夸张场景强化

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 3.8–5.2 | ECU | static | open | 建立上下文，引入话题焦点。 |
| 2 | 5.2–7.5 | MCU | static | cut | 与观众建立直接联系并传递核心信息。 |
| 3 | 7.5–10.2 | WS | static | cut | 利用夸张的视觉隐喻强化文案表达。 |

## Prompt templates

### surreal-b-roll

```text
Wide shot of {subject} doing {action} in front of a {location} with a {surreal_element} happening in the background, {lighting}, cinematic, highly detailed --ar 9:16
```

### detail-b-roll

```text
Extreme close up of {object} on a {surface}, {details}, cinematic lighting, shallow depth of field --ar 9:16
```

## QA checklist

- B-roll视觉是否足够夸张吸睛？
- 字幕是否具有空间景深感而非简单2D贴图？
- 单镜头时长是否控制在3秒以内？

## Pitfalls

- 3D字幕遮挡了画面核心主体
- 口播与B-roll色彩反差过小导致缺乏冲击力

## Likely tools

Midjourney, Runway Gen-2, After Effects — 实拍或数字人口播 -> AI图生视频生成夸张B-roll素材 -> 在AE中进行摄像机追踪合成3D字幕 -> 剪辑软件最终合成。 (confidence: medium)

## Open questions

- 无法确定主讲人是真人实拍抠像还是AI生成的数字人。
- 具体的3D字幕是全手动AE制作还是使用了特定的快捷模板插件。
- 由于静音，无法确认音效编排的具体细节。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
