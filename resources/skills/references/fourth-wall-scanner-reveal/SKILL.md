---
name: fourth-wall-scanner-reveal
description: "生成角色用设备扫描观众并揭晓搞笑结果的视频。适用于打破第四面墙的互动meme。"
---

# 扫描仪检测Meme

通过打破第四面墙的扫描仪视角和特写屏幕上的反转文字，制造冷幽默效果。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作鉴定观众成分的幽默视频
- 需要打破第四面墙的互动桥段

## Inputs

- character_description
- device_name
- punchline_text

## Workflow

1. 生成角色用{device_name}直指镜头的开场画面及动画。
2. 生成{device_name}屏幕的极限特写，清晰显示{punchline_text}。
3. 生成角色放下设备、面无表情盯镜头的反应画面。
4. 按顺序硬切组装，并在特写画面前加入设备扫描音效。

## Techniques

- **第四面墙互动**：让角色将工具直指镜头中心，配合光效（如激光）模拟对观众的物理扫描动作。（见镜头 1）
- **特写文字反转**：用无缝硬切进入设备屏幕的极限特写，直接用文字呈现Punchline，比动作或语音更具视觉冲击力。（见镜头 2）

## Structure of the reference

- Format: 9:16, 10.11 s, 3 shots — 冷幽默慢节奏，11.87 cuts/min
- Hook: 面无表情的火柴人角色直视镜头，用扫描仪向观众发射红色激光。
- Beats: 互动扫描 → 特写揭晓 → 冷漠反应

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–6.0 | WS | static | open | 打破第四面墙，建立与观众的互动并铺垫悬念。 |
| 2 | 6.0–7.4 | ECU | static | cut | 揭晓检测结果，抛出笑点。 |
| 3 | 7.4–10.1 | WS | static | cut | 留白，用角色的冷漠反应强化幽默感。 |

## Prompt templates

### scan_action

```text
3D render of {character_description} holding a {device_name}, aiming it directly at the camera with a scanning light, solid background.
```

### screen_reveal

```text
Extreme close up of a {device_name} digital screen displaying the text '{punchline_text}', photorealistic.
```

## QA checklist

- 角色是否直接与镜头互动？
- 特写镜头中的文字拼写是否准确且易读？
- 结尾是否有足够的静止时间来沉淀笑点？

## Pitfalls

- AI生成的屏幕文字容易拼写错误，需后期修正。
- 中景和特写镜头间的设备外观不统一。

## Likely tools

Midjourney, Runway Gen-3 Alpha, CapCut — AI生成静帧起点 -> 视频大模型生成动作 -> 剪辑软件中可能进行了屏幕文字的追踪替换或合成。 (confidence: medium)

## Open questions

- 屏幕上的文字'100% Gay'是AI直接生成的还是后期合成的。
- 原视频的具体音频内容（因电平极低无法听清）。
- 具体使用的视频生成模型（Luma, Kling或Runway均可实现）。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
