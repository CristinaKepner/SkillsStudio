---
name: epic-spatial-camera-moves
description: "生成具有极强空间纵深感与大运镜（穿透、后撤、环绕）的史诗级视频片段，适用于宏大场景与奇观展示。当用户要求“展现宏大体量”或“震撼的长镜头”时触发。"
---

# 盛唐大空间运镜与视觉一致性

通过大范围平滑运镜、前景遮挡与统一的暖调灯火，展现宏伟古风奇观与空间纵深。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要展现建筑/环境巨大尺度的震撼感时
- 需要通过流畅长镜头提升视频大片感时

## Inputs

- subject
- environment
- camera_move
- lighting_style

## Workflow

1. 解析用户需求，拆分前景、中景（主体）和远景。
2. 选择合适的大空间运镜策略（拉宽、穿透、环绕）。
3. 组装提示词，强调尺度感、光影对比与镜头运动的连贯性。
4. 要求视频生成模型输出5秒以上的时长以确保运镜充分展开。

## Techniques

- **前景遮挡转场运镜 (Foreground Wipe)**：1. 生成带明确前景（如布料、柱子）的基础图像。2. 提示词中强制指定“穿过前景（move past foreground）”。3. 利用AI视频生成的物理延展性完成遮挡后的视觉替换。（见镜头 1）
- **大范围退移展现体量 (Mega Pull-Out)**：1. 构图以人物或局部细节居中。2. 使用支持大幅度运动的AI模型（如Kling），输入“fast zoom out, reveal massive scale”指令。3. 确保背景具有分层嵌套的建筑结构以体现纵深。（见镜头 2）
- **高空环绕奇观 (High-Altitude Orbit)**：1. 设定主体悬空于庞大背景之上（如山顶、天空）。2. 视频生成时指定“360 orbit around subject”或配合相机控制笔刷。3. 增加粒子特效（烟花、孔明灯）丰富空间动态。（见镜头 3）

## Structure of the reference

- Format: 16:9, 23.2 s, 3 shots — 舒缓大气，长镜头调度，约7.5刀/分钟
- Hook: 镜头贴近水面莲花灯穿行，借红色纱幔前景遮挡平滑过渡至人物回眸，代入感极强。
- Beats: 环境铺垫与人物引出 → 空间后退展现宏大体量 → 高空环绕推向奇观高潮

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 20.0–28.0 | WS to CU | push in and pan | open | 建立夜游场景，利用前景遮挡无缝引出核心人物。 |
| 2 | 36.0–43.2 | MS to EWS | fast pull out | cut | 制造视觉冲击，通过极端的由近及远运镜展现建筑的宏大体量。 |
| 3 | 72.0–80.0 | WS to MCU | orbit | cut | 结合高空危险感与绝美夜景，将情绪推至高潮。 |

## Prompt templates

### 空间后撤展现宏大

```text
Fast zoom out, starting from {subject} in the foreground, pulling back rapidly to reveal a massive {environment}, {lighting_style}, cinematic, epic scale, high detail.
```

### 高空环绕

```text
High altitude shot, camera 360 orbits around {subject}, floating above a vast {environment}, dynamic background elements, {lighting_style}, dramatic perspective.
```

## QA checklist

- 运镜是否流畅且具有明显的空间位移？
- 后撤或环绕时主体是否发生严重的形变崩坏？
- 背景是否展现了足够的纵深与宏大感？

## Pitfalls

- AI在大幅度后撤时容易失去对主体的焦点，导致主体模糊或变异。
- 提示词缺乏前景设定会导致运镜显得平庸，缺乏参照物。

## Likely tools

Midjourney, Kling, CapCut — Midjourney生成高质感一致性首尾帧 -> 导入Kling（或类似支持大动态长镜头的模型）进行图生视频并添加运镜提示词 -> 延长至8秒 -> 剪映拼接并配乐。 (confidence: high)

## Open questions

- 具体的音频配乐和旁白音色（音频为静音数据）。
- 确切的视频生成模型版本（长运镜极佳，疑似Kling 1.0或Minimax）。
- 部分复杂运镜（如前景遮挡）是否通过了关键帧首尾插帧或AE辅助合成。


## 来源

逆向自一条赛事作品。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
