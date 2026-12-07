---
name: fpv-spatial-flythrough
description: "生成FPV无人机视角的连续穿梭视频，实现室内外空间的无缝衔接与动态展示。适用于建筑漫游或奇观展示。"
---

# FPV无人机空间穿越

模拟FPV无人机的高速飞行，实现建筑内外空间的无缝穿越与全景展示。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要展示复杂建筑结构时
- 需要视觉冲击力的一镜到底时

## Inputs

- 起点场景
- 内部场景
- 终点场景
- 光影氛围

## Workflow

1. 将场景拼接成连贯的飞行路径。
2. 整合为包含FPV指令的英文提示词。
3. 调用视频模型进行生成。

## Techniques

- **FPV连续空间穿越**：在提示词中明确指定“FPV drone shot”，并按时间顺序描述镜头经过的路径（如：从A进入，穿过B，从C飞出）。使用支持大动态运镜的模型。（见镜头 1）

## Structure of the reference

- Format: 16:9, 8 s, 1 shots — 平缓连贯，0剪辑/分钟
- Hook: 第一人称视角高速掠过吊桥，直冲树屋内部。
- Beats: 外部逼近 → 内部穿梭 → 飞出俯瞰

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–8.0 | WS | FPV, push in, roll | open | 展示树屋复杂的空间结构和周围环境的宏大感。 |

## Prompt templates

### text-to-video-fpv

```text
FPV drone shot, continuous flying through {start_scene}, entering the {interior_scene}, and exiting to reveal {end_scene}, {lighting_style}, wide angle lens, dynamic motion.
```

## QA checklist

- 镜头是否保持连续推进
- 空间内外转换是否自然
- 是否有广角畸变和倾斜的FPV特征

## Pitfalls

- 空间转换时模型产生结构坍塌
- 飞行速度过快导致画面模糊

## Likely tools

Kling, Luma Dream Machine, Runway Gen-3 Alpha — 文本生成视频（Text-to-Video），或使用图生视频（Image-to-Video）控制首帧建筑外观。 (confidence: high)

## Open questions

- 生成视频的具体模型（当前多个先进模型均可实现）
- 是否使用了首帧图像控制


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
