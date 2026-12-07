---
name: anime-fight-sequence
description: "生成多视角2D动漫格斗场景，包含对峙、攻击、反击与特写四个节拍。适用于动作动画或热血混剪制作。"
---

# 动漫格斗动作分镜

通过多角度切换和特写镜头展现2D动漫风格的激烈格斗动作。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想做一个动漫打斗视频
- 生成两个角色的对决分镜
- 制作动作类动画短片

## Inputs

- 角色A特征
- 角色B特征
- 场景描述

## Workflow

1. 设定场景和双角色特征，提取核心服装关键词。
2. 生成全景视角下的双人对峙画面。
3. 生成角色A发动攻击的中景动态画面。
4. 生成角色B反击的低视角画面，强化视觉冲击。
5. 生成角色A的面部特写，用于情绪收尾。
6. 将四帧图像转为视频并按顺序拼接。

## Techniques

- **动态视角切换**：将连贯的格斗动作拆分为不同景别（全景、中景、仰拍、特写），每次攻防转换配合一次剪辑和视角变化。（见镜头 1, 2, 3, 4）
- **多镜头角色一致性**：在提示词中固定角色的核心视觉特征（如“黑色背心”、“蓝色耳机”、“白色空手道服”），确保切镜时不穿帮。（见镜头 1, 2, 3, 4）

## Structure of the reference

- Format: 16:9, 7.04 s, 4 shots — 中速，约25剪/分钟
- Hook: 两位动漫角色在铁笼中摆出格斗对峙姿态。
- Beats: 对峙 → 攻击 → 反击 → 特写

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–2.3 | WS | static | open | 交代环境与敌我双方位置。 |
| 2 | 2.3–4.0 | MS | static | cut | 展现主动攻击动作。 |
| 3 | 4.0–5.5 | WS | static | cut | 通过仰拍增强反击的气势。 |
| 4 | 5.5–7.0 | CU | static | cut | 动作后的情绪定格与人物塑造。 |

## Prompt templates

### 对峙

```text
2d anime style, wide shot, {character_A} and {character_B} in fighting stance, facing each other, {scene_background}.
```

### 攻击

```text
2d anime style, medium shot, {character_A} attacking {character_B} with a kick, dynamic action pose, {scene_background}.
```

### 反击

```text
2d anime style, low angle shot, {character_B} counter-attacking {character_A}, intense combat, {scene_background}.
```

### 特写

```text
2d anime style, close up face of {character_A}, intense expression, detailed eyes, {scene_background}.
```

## QA checklist

- 四个镜头中的角色特征是否保持一致？
- 景别是否按照全景、中景、低视角全景、特写变化？
- 视觉风格是否为标准的2D平涂动漫风？

## Pitfalls

- AI生成大幅度肢体动作时容易出现结构崩坏。
- 镜头切换时角色服装或配饰细节丢失。
- 缺乏音效支持会导致画面打击感减弱。

## Likely tools

Seedance, Midjourney (生成关键帧) — 先使用图像模型生成统一画风和角色的四张分镜图，随后导入Seedance等图生视频工具生成动态，最后在剪辑软件中拼合。 (confidence: high)

## Open questions

- Seedance中是否使用了特定的Video2Video参考视频来约束动作幅度。
- 原作者是否在生成后进行了帧插值或局部重绘修复。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
