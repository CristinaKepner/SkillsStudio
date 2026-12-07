---
name: ai-character-flow-editing
description: "用于制作具有高完播率和视觉冲击力的口播短视频。通过抠像、动态背景替换、穿插于人物前后的动态排版以及快速黑白B-roll剪辑，极大提升视频的专业感。"
---

# 爆款口播：动态排版与背景流转

通过人物抠像结合背景无缝切换，叠加穿插于人物前后的动态排版与高频B-roll剪辑，打造极具视觉冲击力的口播视频。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想做一个不仅是干讲的口播视频
- 如何让我的知识分享类短视频更有视觉冲击力
- 教我做这种文字在人物前后飞的特效视频

## Inputs

- 口播文案与录音
- 绿幕或干净背景的口播原始视频素材
- 相关的B-roll视频素材（可选）

## Workflow

1. 分析{口播文案}，提取3-5个核心关键词用于动态排版，并规划B-roll插入的时机。
2. 对{口播原始视频素材}进行抠像处理，将人物主体与背景分离为两个图层。
3. 根据文案语境，为人物下方图层匹配或生成合适的动态背景。
4. 设计动态排版：将提取的关键词使用醒目的字体，分别放置在人物图层的上方和下方，添加随语音节奏弹出的关键帧动画。
5. 将{B-roll视频素材}处理为黑白高对比度风格，在文案解释或情绪铺垫处，进行0.5-1秒的快速卡点混剪。
6. 为所有的文字出现和画面转场添加Whoosh/Impact音效，输出最终视频。

## Techniques

- **沉浸式动态排版（3D空间感文字）**：在AE或专业剪辑软件中，将人物从原背景中抠出（Rotobrush或绿幕）。创建多个文字图层，将其分别放置在人物图层的上方（前景）和下方（背景）。为文字添加缩放、平移关键帧，使其配合口播节奏弹出或划过，营造出文字围绕人物的空间感。（见镜头 4）
- **口播背景无缝流转**：拍摄时保证主体光线稳定且边缘清晰。使用AI工具（如Midjourney生成背景，结合ComfyUI工作流保持人物一致性）或传统的抠像技术，在讲述到特定关键词（如“世界各地”）时，瞬间将背景替换为匹配的场景（如迪拜），人物动作保持连贯。（见镜头 3）
- **情绪流黑白B-roll卡点混剪**：收集大量与主题相关的幕后工作素材（BTS）。在剪辑时将这些素材去色处理成黑白，以增加画面的高级感和统一性。根据背景音乐的重拍，以极快的节奏（0.5-1秒/镜头）进行剪辑，并在每个镜头中央叠加简短的引导词。（见镜头 7, 8, 9, 10, 11, 12, 13）

## Structure of the reference

- Format: 9:16, 21.94 s, 13 shots — 极快，充满视觉刺激与信息密度，约24剪辑/分钟
- Hook: 以美元特写和暗黑工作场景极速切入，主讲人出现后背景瞬间从室内切换至迪拜，配合跳跃的文字瞬间抓住观众眼球。
- Beats: 视觉冲击钩子 → 动态背景与排版展示痛点 → 黑白B-roll快速混剪强化专业人设

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 3.7–4.4 | ECU | static | open | 以金钱符号作为强有力的视觉和心理钩子，吸引注意力。 |
| 2 | 4.4–5.1 | MCU | static | cut | 建立人物“努力工作”的场景上下文，承接开头的悬念。 |
| 3 | 5.1–8.7 | MS | static | cut | 正式引入主讲人，通过炫酷的背景切换和排版展示技术实力，留住观众。 |
| 4 | 8.7–15.8 | MCU | static | cut | 利用空间感极强的动态排版强调核心痛点（例如价格竞争），增强说服力。 |
| 5 | 24.4–25.2 | CU | static | cut | 作为段落分隔符，清晰提示接下来的内容要点。 |
| 6 | 25.2–26.4 | CU | static | cut | 作为B-roll混剪的开始，视觉化呈现“视频素材”的概念。 |
| 7 | 26.4–27.1 | MS | static | cut | 展示幕后工作状态（BTS），增加真实感和专业度。 |
| 8 | 27.1–28.0 | CU | static | cut | 继续B-roll的节奏，强化“拍摄与结果”的关联。 |
| 9 | 28.0–29.0 | MS | static | cut | 展现深度工作的状态，配合口播内容强调“理解内容”的重要性。 |
| 10 | 29.0–29.7 | MS | static | cut | 展现剪辑工程的复杂性，突显专业技能。 |
| 11 | 29.7–30.4 | MS | static | cut | 展示不同的工作场景，保持画面的快速变化。 |
| 12 | 30.4–31.6 | MCU | static | cut | 以带有仪式感的动作（戴耳机）作为情绪转折，引导观众进入专注状态。 |
| 13 | 31.6–32.1 | MS | static | cut | 结束B-roll混剪段落，将视觉焦点重新引向具体的软件操作层面。 |

## Prompt templates

### 背景生成

```text
A cinematic background suitable for a talking head video, {scene_description, e.g., a modern dark office setup / a glowing cyberpunk city skyline}, out of focus, shallow depth of field, moody lighting, 8k resolution.
```

### B-roll生成

```text
Black and white cinematic shot of {action, e.g., hands typing on a glowing keyboard / someone putting on headphones}, high contrast, dramatic shadows, professional studio lighting.
```

## QA checklist

- 人物抠像边缘是否干净，是否有残留的背景色？
- 动态文字是否与人物形成了明显的空间前后关系？
- B-roll段落的剪辑节奏是否明显快于常规口播段落？
- 关键画面的切换和文字的出现是否有匹配的音效支持？

## Pitfalls

- 抠像时人物动作幅度过大导致边缘模糊或穿帮。
- 动态文字过多或停留时间过短，导致观众无法看清信息。
- B-roll素材的风格与口播主画面差异过大，显得突兀（使用黑白处理可有效规避此问题）。

## Likely tools

After Effects, Premiere Pro, CapCut, Midjourney (背景生成) — 绿幕/干净背景实拍 -> 视频导入After Effects进行人物抠像分离图层 -> 导入或生成新背景 -> 在AE中制作穿插于人物前后的动态文字动画 -> 导出后在Premiere或CapCut中加入黑白B-roll素材进行快节奏混剪 -> 添加音效与配乐。 (confidence: medium)

## Open questions

- 原帖提到'using a single reference image'来实现角色在不同背景下的一致性，这暗示可能使用了结合IP-Adapter的AI视频生成工作流（如ComfyUI），而非传统的实拍+抠像。从画面观察很难绝对断定，因为最终效果与高质量抠像非常接近。
- 视频的具体背景配乐和音效细节无法从无声数据中提取，仅能基于该类视频的常规套路进行推测。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
