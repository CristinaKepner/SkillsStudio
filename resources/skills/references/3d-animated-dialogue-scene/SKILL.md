---
name: 3d-animated-dialogue-scene
description: "构建一个3D动画风格的对话场景，包含环境交代、正反打特写冲突以及通过肢体互动达成共识的收尾。适用于生成谈判、对峙或密谋类剧情片段。"
---

# 3D动画正反打与情绪转折

通过全景交代环境后快速切入特写正反打，并用精细的面部表情和肢体接触完成角色关系的转折。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要展现两个角色之间的谈判或对话
- 需要通过表情和动作体现角色关系的转变
- 制作带有戏剧冲突的3D动画短片

## Inputs

- scene_description
- character_A_description
- character_B_description

## Workflow

1. 生成包含{scene_description}的广角镜头，让{character_A}和{character_B}先后入画并对视。
2. 生成{character_A}的特写过肩镜头，表现出紧张或惊讶的表情。
3. 生成{character_A}的正面特写，表现激动的陈述或愤怒。
4. 生成{character_B}的正面特写，表现自信或狡黠的反应。
5. 生成两人的中景同框，表情放松，{character_B}对{character_A}做出友好的肢体接触（如拍手、搭肩）。

## Techniques

- **经典对话正反打 (Shot/Reverse Shot)**：1. 确定对话轴线。2. 分别以两名角色的视角或过肩视角生成特写镜头。3. 剪辑时交替出现，确保视线方向相对。（见镜头 2, 3, 4）
- **微表情与肢体互动转折**：1. 冲突阶段使用紧张、愤怒的夸张表情。2. 转折时切换到微笑等放松表情。3. 使用手部搭触等具象化的肢体动作来表现关系的拉近或同盟的建立。（见镜头 3, 4, 5）

## Structure of the reference

- Format: 16:9, 15.13 s, 5 shots — 中等节奏，约12剪辑/分钟
- Hook: 广角空镜开场交代暗调环境，两只形态各异的动物随即同框对峙。
- Beats: 环境与角色交代 → 特写正反打对峙 → 情绪变化 → 肢体接触达成同盟

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–5.1 | WS | static | open | 交代故事发生的空间位置、氛围及双方角色的体型差异。 |
| 2 | 5.1–7.1 | CU | static | cut | 利用过肩镜头建立对话轴线，展现被动方的情绪反应。 |
| 3 | 12.1–14.8 | CU | static | cut | 展现角色的反抗或强调某事，推进冲突。 |
| 4 | 14.8–17.7 | CU | static | cut | 给出对手的反应，暗示局势尽在掌握。 |
| 5 | 17.7–20.1 | MS | static | cut | 通过肢体动作和一致的表情，宣告同盟达成，为片段收尾。 |

## Prompt templates

### establishing_shot

```text
3D animation style, wide shot of {scene_description}. {character_A} appears, then {character_B} is revealed. They look at each other. Cinematic lighting, deep shadows.
```

### reaction_shot_A

```text
3D animation style, over the shoulder shot from {character_B}'s perspective, focusing on {character_A}'s surprised and nervous face. {character_B}'s back is blurred in the foreground.
```

### resolution_shot

```text
3D animation style, medium shot. {character_A} and {character_B} are standing together, smiling in agreement. {character_B} touches {character_A}'s hand in a friendly gesture.
```

## QA checklist

- 角色在不同镜头中是否保持了视觉上的一致性？
- 正反打镜头中两人的视线方向是否正确相对？
- 收尾镜头是否成功表现了物理的肢体接触？

## Pitfalls

- AI生成过肩镜头时容易导致前景角色变形或喧宾夺主。
- 肢体接触（特别是手部互动）在生成时容易出现肢体融合或手指畸变。
- 正反打的视线不匹配会破坏空间感。

## Likely tools

Midjourney, Runway Gen-3 / Kling — Midjourney生成连贯的3D角色与场景关键帧 -> 图像转视频模型（如Kling）生成表情变化与肢体动作 -> 后期软件剪辑并配音。 (confidence: high)

## Open questions

- 无法确定具体的视频生成模型，肢体接触的连贯性可能是通过多次抽卡或首尾帧控制实现的。
- 原视频的具体台词和音效设计未知。


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
