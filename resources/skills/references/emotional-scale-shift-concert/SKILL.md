---
name: emotional-scale-shift-concert
description: "生成情绪张力与大场面反差视频。通过特写切入，极速后拉展现宏大背景，最后以肢体动作收尾，适用于高光时刻或名场面再现。"
---

# 演唱会情绪爆发与极速拉爆转场

通过极近景的饱满情绪开场，并结合极速后拉长镜头展现宏大舞台，形成强烈视觉与情感反差。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 表现人物情感爆发
- 展现演讲或演唱会高潮
- 体育竞技胜利时刻

## Inputs

- subject (主体描述)
- emotion (情感状态)
- grand_environment (宏大背景)
- closing_action (收尾动作)

## Workflow

1. 生成主体面部极限情绪特写（无背景）。
2. 生成带相关道具的主体近景。
3. 使用运镜提示词（Fast zoom out）生成从近景拉远至{grand_environment}的长镜头。
4. 生成主体在环境中的中景{closing_action}。
5. 剪辑：前两镜时长<1秒，后两镜3-4秒。

## Techniques

- **极速空间缩放 (Crash Zoom Out)**：使用AI视频工具的运镜控制（Zoom Out），起始帧设定为主体近景，通过提示词引导生成包含成千上万元素的宏大背景，实现从微观到宏观的连续拉出。（见镜头 3）
- **情绪递减剪辑法**：前两镜（特写）控制在1秒以内，快速建立情绪；大场面和收尾镜头拉长至3-4秒，让观众有时间消化宏大视觉和情绪余韵。（见镜头 1, 2, 3, 4）

## Structure of the reference

- Format: 3:4, 9.1 s, 4 shots — 先急后缓，前段碎剪（秒内），后段长镜头释放情绪（约20切/分钟）
- Hook: 极近景特写展现主体挂满泪水的脸和极致的嘶吼表情，直击视觉。
- Beats: 情绪特写 → 动作交代 → 极速后拉展现宏大视效 → 余韵与情绪收尾

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–0.5 | ECU | static | open | 瞬间建立极致的情感共鸣。 |
| 2 | 0.5–1.2 | CU | static | cut | 补充交代手部动作与道具（麦克风），强化演唱情境。 |
| 3 | 1.2–5.4 | EWS | fast pull out | cut | 制造极强的空间缩放反差，将个体情绪放大至宏大场景中。 |
| 4 | 5.4–9.1 | MS | static | cut | 情绪沉淀与收尾，给观众留白。 |

## Prompt templates

### shot_1_ecu

```text
ECU of {subject}, {emotion}, extreme detailed expression, cinematic lighting, blurred background.
```

### shot_3_zoom_out

```text
Fast zoom out from {subject} to extreme wide shot of {grand_environment}, epic scale, cinematic camera movement.
```

## QA checklist

- 镜头3是否实现了流畅的从近到远空间拉出？
- 前两镜是否足够短促且情绪饱满？
- 主体特征在远景中是否保持基本一致？

## Pitfalls

- 极速后拉镜头容易导致主体面部变形或背景生成崩坏。
- 特写镜头情绪过激容易触发AI面部扭曲瑕疵。

## Likely tools

Seedance, Runway Gen-2, Kling — Midjourney生成关键帧 -> AI视频工具图生视频（运用Zoom运镜控制） -> 剪映组合并调整变速。 (confidence: medium)

## Open questions

- 原视频的具体音频配乐无从考证。
- 镜头3的极速拉远是通过模型原生Zoom运镜实现，还是多段视频拼接后期的伪运镜处理。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
