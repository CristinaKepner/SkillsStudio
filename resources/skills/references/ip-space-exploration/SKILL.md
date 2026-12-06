---
name: ip-space-exploration
description: "生成一段IP角色在太空探索的短视频，包含出舱、科幻交互、接触发光物体的三镜头递进。"
---

# IP太空漫游与互动

通过远景出场、中景交互到特写情感建立的三镜头递进，展现IP角色在太空的奇妙探索。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作IP形象宣传片
- 需要生成科幻可爱风的叙事短片

## Inputs

- character_description
- object_to_interact

## Workflow

1. 生成远景：太空舱开门，角色飘出。
2. 生成中景：角色与全息UI界面交互。
3. 生成特写：角色伸手触碰发光的{object_to_interact}。

## Techniques

- **标准三段式景别递进**：按“远景（环境与出场） -> 中景（动作与探索） -> 特写（情绪与互动）”的逻辑串联镜头，完成基础叙事。（见镜头 1, 2, 3）
- **发光光源引导视线与情绪**：在提示词中加入强发光物体（如glowing holographic interface, glowing star），利用光源照亮角色面部，并将角色动作（伸手）指向光源。（见镜头 2, 3）

## Structure of the reference

- Format: 9:16, 10.54 s, 3 shots — 舒缓平稳，约12剪辑/分钟
- Hook: 太空舱门开启，IP角色失重飘出，迅速建立科幻童话的世界观。
- Beats: 环境交代与出场 → 科幻交互探索 → 特写情感接触

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–4.5 | WS | static | open | 交代太空环境，引出主体角色。 |
| 2 | 4.5–6.9 | MS | static | cut | 展示角色的探索行为与科幻设定。 |
| 3 | 6.9–10.5 | CU | static | cut | 拉近距离，通过可爱互动建立情感共鸣。 |

## Prompt templates

### shot_1_ws

```text
3D animation style, deep space background with planets, a sci-fi spaceship pod. The door opens and a {character_description} floats out.
```

### shot_2_ms

```text
3D animation style, {character_description} floating in space, interacting with a futuristic glowing holographic interface.
```

### shot_3_cu

```text
3D animation style, close up of {character_description} in space, smiling and reaching out to touch a glowing {object_to_interact}.
```

## QA checklist

- 角色特征在三个镜头中是否保持一致？
- 特写镜头中，发光物体是否正确照亮了角色的脸部？
- 景别是否按照远景、中景、特写的顺序递进？

## Pitfalls

- 角色在不同镜头中发生严重变形（需固定特征词或使用垫图）。
- 背景星空在特写时过于杂乱，抢夺视觉焦点。

## Likely tools

Midjourney, Kling / Gen-2 — Midjourney生成强一致性的角色与场景关键帧 -> 图生视频工具生成动态 -> 剪映拼接并添加音效。 (confidence: medium)

## Open questions

- 视频是否使用了专门的IP角色Lora模型维持一致性。
- 具体的环境音效与音乐风格设计。


## 来源

逆向自一条赛事作品。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
