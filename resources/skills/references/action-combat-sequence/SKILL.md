---
name: action-combat-sequence
description: "生成一段快节奏的近身格斗视频序列。通过手持中景、动作连贯匹配剪辑、情绪特写以及突发反击等多种景别和节奏的切换，营造具有电影感的动作场景。"
---

# AI动作电影感近身格斗运镜与剪辑

通过手持感运镜、动作卡点剪辑与景别切换，构建高燃流畅的近身格斗场景。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要制作燃向动作混剪
- 生成电影级别的打斗场景
- 需要表现角色的战术素养与反应能力

## Inputs

- character_a_desc
- character_b_desc
- environment
- combat_style

## Workflow

1. 生成中景镜头：角色A与角色B发生激烈的肢体碰撞与格挡，带有强烈的动态模糊。
2. 生成全景镜头：承接上一动作，展示一方被击退或双方拉开距离的对峙姿态。
3. 生成特写镜头：聚焦其中一方带有杀气或愤怒的面部表情。
4. 生成突发镜头：切换场景或角度，角色在平静状态下突遭袭击并迅速闪避反击。

## Techniques

- **动作连贯匹配剪辑 (Action Match Cut)**：在前一个镜头动作发力的瞬间（如踢腿命中或格挡）进行剪辑，下一个镜头接续该动作的后摇或落地姿态。（见镜头 1, 2）
- **情绪缓冲特写 (Reaction Buffer)**：在两段激烈的全景/中景打斗之间，插入0.5-1秒的角色面部特写，展现愤怒或惊讶，控制节奏并积蓄下一波打斗的能量。（见镜头 3）
- **突发动作转场 (Surprise Attack Transition)**：新场景以相对静态的动作（如打电话）开场，在1秒内迅速引入画外攻击打破平静，形成强烈的视觉反差。（见镜头 4）

## Structure of the reference

- Format: 9:16, 9.53 s, 4 shots — 快节奏，动作导向，约 25 剪/分钟
- Hook: 两人在狭窄走廊中瞬间爆发激烈的近距离踢打与格挡。
- Beats: 近身交锋 → 距离拉开与对峙 → 情绪特写 → 场景切换与突发反击

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 11.6–13.1 | MS | handheld | open | 建立冲突，展现激烈的物理对抗。 |
| 2 | 13.1–14.1 | WS | static | match cut | 展示动作结果，拉开空间距离准备下一回合。 |
| 3 | 14.1–15.0 | MCU | push in | cut | 放大情绪反应，建立紧张感与压迫感。 |
| 4 | 15.0–21.1 | MS | handheld | cut | 转移场景，通过突发袭击再次拉升动作戏的肾上腺素。 |

## Prompt templates

### clash_shot

```text
Medium shot, {character_a_desc} and {character_b_desc} engaged in intense close-quarters {combat_style} in {environment}, dynamic action, motion blur, handheld camera.
```

### reaction_shot

```text
Close up, {character_a_desc} showing an intense, angry expression in {environment}, cinematic lighting, pushing in.
```

### surprise_attack

```text
Medium shot, {character_b_desc} standing casually in {environment}, suddenly ducking to avoid a surprise attack, immediately shifting into a combat stance, shaky cam.
```

## QA checklist

- 各镜头之间的角色外观是否保持基本一致？
- 动作过渡是否有逻辑（例如攻击与受击的因果关系）？
- 镜头是否有足够的手持晃动感以增强动作张力？

## Pitfalls

- AI在生成快速肢体动作时容易出现多余的手臂或腿，需要反复抽卡或使用严格的视频参考。
- 特写镜头与全景镜头的光影方向不一致，破坏空间连贯性。

## Likely tools

Seedance 2.0 — 大概率采用视频生视频 (Video-to-Video) 工作流，输入真人动作捕捉或电影打斗素材作为控制参考，通过Seedance进行风格化转绘，最后在后期软件中进行卡点剪辑。 (confidence: high)

## Open questions

- 具体的音频配乐和音效卡点策略（原视频静音）。
- 生成过程中是否使用了真人动作视频作为 ControlNet/V2V 的底层参考。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
