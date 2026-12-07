---
name: neon-portrait-interaction
description: "生成带有霓虹环境光的肖像视频，主体与镜头产生眼神交流及微小肢体动作，配合缓慢下移的运镜，营造吸引人的氛围。"
---

# 霓虹夜店风人物互动长镜头

利用夜店霓虹光效、人物眼神交流与平缓下移的镜头，营造出强烈的视觉吸引力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要制作氛围感强烈的人物特写
- 需要作为短视频片头吸引观众停留

## Inputs

- 主体描述 (subject)
- 环境与光效 (environment and lighting)
- 特定微动作 (subtle action)

## Workflow

1. 生成符合光影和姿态要求的起始图片。
2. 导入视频模型，设置 Y 轴缓慢下移的镜头控制。
3. 编写提示词强调主体的眼神交流和面部微表情。

## Techniques

- **眼神与微动作互动**：在视频生成提示词中强调“look directly at the camera”、“subtle smile”以及特定的手部小动作（如“playing with hair”），增强画面的生命力。（见镜头 1）
- **平缓下移运镜**：在图生视频工具中，设置微弱的 Y 轴负向运动（Pedestal down）或 Tilt down，使画面产生呼吸感，引导视线。（见镜头 1）

## Structure of the reference

- Format: 16:9, 6 s, 1 shots — 单镜头，无剪辑
- Hook: 霓虹灯光下，年轻女子把玩头发并与镜头建立眼神交流。
- Beats: 吸引注意 → 眼神交流与微表情变化

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–6.0 | MS | 缓慢下移 (pedestal down) | open | 建立角色形象，通过眼神互动拉近与观众的距离。 |

## Prompt templates

### 图生视频提示词

```text
A portrait of {subject} in a {environment}, {lighting} lighting. The subject is {subtle_action}, looking directly at the camera with a subtle smile. Slow downward camera movement, high quality, cinematic.
```

## QA checklist

- 主体是否与镜头有明确的眼神交流？
- 指定的小动作是否自然且没有崩坏？
- 镜头是否有平滑的下移运动？

## Pitfalls

- 提示词中动作幅度过大导致画面扭曲。
- 霓虹光效在视频生成过程中闪烁过于剧烈。

## Likely tools

Midjourney (图像生成), Seedance / Kling (视频生成) — 先生成高质量且符合光影要求的人物静帧，再通过图生视频模型添加镜头下移和表情动作。 (confidence: medium)

## Open questions

- 原视频的具体音频内容。
- 生成过程中是否使用了局部重绘或特定的控制网（ControlNet）来稳定面部。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
