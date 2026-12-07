---
name: cinematic-tracking-shot
description: "生成带有平滑跟随运镜和主体回眸动作的连续镜头，适用于人物漫步、场景展示，能营造极强的代入感和电影质感。"
---

# 一镜到底平滑跟随跟拍

一段带有强烈逆光和电影质感的平滑跟随镜头，通过主体中途回眸打破单调并建立视觉焦点。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要一镜到底的跟随视角
- 想要表现人物在场景中行走并与镜头互动

## Inputs

- subject_description
- scene_description
- lighting_atmosphere

## Workflow

1. 解析用户提供的主体、场景和光影。
2. 构建融合了运镜指令（如tracking shot）和动作指令（如looking back）的英文提示词。
3. 推荐用户使用支持运镜控制或视频参考的AI生成工具。

## Techniques

- **平滑跟随运镜与动作控制**：在视频生成提示词中明确写入'tracking shot from behind'和'smooth forward motion'来锁定镜头运动。同时加入'turns head to look back'来控制人物在行走中途的回眸动作。使用支持镜头控制或视频生视频（Video-to-Video）的AI工具，并提供平滑向前推进的参考视频。（见镜头 1）

## Structure of the reference

- Format: 16:9, 7.08 s, 1 shots — 缓慢连贯，无剪辑 (0 cuts/min)
- Hook: 温暖逆光下人物背影前行，平滑且稳定的摄影机跟随营造出强烈的临场感。
- Beats: 跟随前行 → 回眸互动 → 继续前行

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–7.1 | MS | push in | open | 建立场景深度与人物关系，展现平滑稳定的运镜能力。 |

## Prompt templates

### tracking-and-look-back

```text
{subject_description} walking down {scene_description} away from the camera, {lighting_atmosphere}, cinematic tracking shot from behind, smooth forward motion, turns head to look back over shoulder.
```

## QA checklist

- 摄影机是否平滑向前跟随主体
- 主体是否有清晰的回头动作
- 背景透视是否有纵深变化

## Pitfalls

- AI生成连贯行走动作时，脚部容易出现形变或滑步。
- 回头动作幅度过大可能导致面部特征崩坏。

## Likely tools

Kling, Runway Gen-3, Jimeng — 极可能采用'视频生视频'（Video-to-Video）或带有运动画笔/镜头控制的图生视频工作流。原贴提到'参考【视频1】'，暗示使用了实拍或基础的3D前推视频作为运动参考垫底。 (confidence: medium)

## Open questions

- 原帖标题描述为'26秒一镜到底:昼夜交替四季流转'，但提供的素材仅为7秒且无昼夜四季变化。推测该7秒素材仅为第一段生成，原作者后续通过多次Extend（延长视频）或后期剪辑转场实现了26秒的四季流转效果。
- 原作者提到的'参考【视频1】和【视频2】'具体内容未知，这可能是决定运镜平滑度的关键因素。


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
