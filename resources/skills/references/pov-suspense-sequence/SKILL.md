---
name: pov-suspense-sequence
description: "生成一段包含‘观察-主观视点-反应’的悬疑视频片段，适用于制造紧张感、展示角色面临未知威胁的场景。"
---

# 视线匹配与主观视点悬疑剪辑

通过“人物注视-主观视点-躲避反打”的经典视线匹配，利用百叶窗作为视觉媒介，营造强烈的悬疑与紧张感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要制造悬疑与紧张感
- 表现角色被追踪或偷窥
- 展示危险逼近的过程

## Inputs

- 角色描述
- 场景描述
- 威胁事物描述
- 前景遮挡物（如百叶窗、门缝、树丛）

## Workflow

1. 生成角色在{场景}中准备观察的镜头。
2. 生成带有{前景遮挡物}的角色面部特写，表现紧张情绪。
3. 生成带有相同{前景遮挡物}的POV镜头，展示{威胁事物}逼近。
4. 生成角色惊恐躲避的反应镜头。

## Techniques

- **视线匹配与主观视点 (Eyeline Match & POV)**：1. 拍摄人物看向某处的特写；2. 剪入人物所看事物的主观镜头，保留相同的前景遮挡物（如百叶窗）；3. 切回人物对该事物的反应。（见镜头 2, 3, 4）
- **前景遮挡营造窥视感**：在人物特写和主观镜头中，均加入百叶窗、门缝等前景遮挡物，限制视野，增加心理压迫感。（见镜头 2, 3）

## Structure of the reference

- Format: 16:9, 8 s, 4 shots — 紧凑悬疑，约30剪/分钟
- Hook: 女人神色慌张地走向窗户并透过百叶窗向外窥视，迅速建立悬念。
- Beats: 起因（走向窗户） → 注视（特写观察） → 威胁（主观视角看到驶来的车） → 反应（惊慌躲避）

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–0.8 | MS | static | open | 交代环境与人物动作，引导视线。 |
| 2 | 0.8–2.4 | CU | static | cut | 展现人物情绪，为接下来的主观镜头做铺垫。 |
| 3 | 2.4–3.5 | WS | static | cut | 揭示威胁来源，增强代入感。 |
| 4 | 3.5–8.0 | MS | static | cut | 展示人物对威胁的反应，推高紧张情绪。 |

## Prompt templates

### Shot 1: Action

```text
Medium shot, {character} in {setting}, moving towards {cover_object}, cinematic lighting, dark and suspenseful atmosphere.
```

### Shot 2: Look

```text
Close up of {character}'s face looking through {cover_object}, fearful expression, dramatic lighting reflecting on face, cinematic.
```

### Shot 3: POV

```text
POV shot looking through {cover_object}, {threat} approaching in the distance, dark {setting}, suspenseful, high contrast.
```

### Shot 4: Reaction

```text
Medium shot, {character} backing away from {cover_object} in fear, hiding, {setting}, dramatic shadows, cinematic.
```

## QA checklist

- 特写镜头和POV镜头是否共用相同的前景遮挡物
- POV镜头的视线方向与光影是否与特写镜头匹配
- 角色的情绪变化是否连贯合理

## Pitfalls

- POV镜头缺乏前景遮挡，导致主观代入感减弱
- 四个镜头的光影风格不统一，破坏场景连贯性

## Likely tools

Midjourney, Runway Gen-2, Pika — Midjourney生成风格一致的关键帧 -> 图生视频工具（如Runway/Pika）添加局部动态 -> 剪辑软件完成视线匹配剪辑 (confidence: medium)

## Open questions

- 具体的图生视频模型及运动控制参数
- 原视频是否使用了局部重绘来保持百叶窗的一致性


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
