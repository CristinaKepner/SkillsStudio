---
name: anime-combat-sequence
description: "Generates a high-impact anime fight sequence using a wide-to-close structure, power-up closeups, and energy blast VFX. Use when the user requests a dynamic, shonen-style battle scene."
---

# 动漫角色高燃动作对决

通过远景冲刺建置与近景高速肉搏的硬切交替，配合夸张的能量光效，营造极具视觉冲击力的动漫对决。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- User wants an anime fight scene
- User asks for a dynamic battle montage
- User needs a shonen style action sequence

## Inputs

- Character A description
- Character B description
- Environment setting
- Primary VFX color

## Workflow

1. Generate EWS of Character A and B dashing towards each other in {Environment setting}.
2. Generate MCU of fast-paced hand-to-hand combat with motion lines.
3. Generate CU of Character A powering up with {Primary VFX color} glowing aura.
4. Generate MS of a massive {Primary VFX color} energy attack pushing forward.
5. Generate WS of Character B sliding backward, resisting the impact with smoke FX.

## Techniques

- **动接动冲击剪辑**：在远景角色冲刺即将接触的瞬间，直接硬切至近景出拳相撞的画面，省去多余的中间移动过程，大幅强化打击感。（见镜头 1, 2）
- **动漫蓄力释放视觉结构**：按顺序呈现：面部特写（带发光特效）蓄力 -> 动作爆发（发招） -> 特效大透视推镜（弹道） -> 远景滑行（受击反馈），形成完整的力量传递链条。（见镜头 5, 6, 7, 8）

## Structure of the reference

- Format: 16:9, 14.49 s, 8 shots — 极快，动作主导的凌厉剪辑
- Hook: 大远景展示两名角色在甲板上高速对冲，瞬间硬切近景肉搏连击。
- Beats: 空间建置与对冲 → 近身高速连击 → 特写蓄力爆发 → 大招释放与受击反馈

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.9 | EWS | static | open | 建置对峙空间与拉满开场张力。 |
| 2 | 3.9–6.5 | MCU | static | cut | 承接冲刺动作，释放力量感。 |
| 3 | 6.5–7.0 | MCU | static | cut | 延续并升级格斗强度。 |
| 4 | 7.6–8.7 | MCU | static | cut | 保持动作节奏连贯性。 |
| 5 | 8.7–10.2 | CU | push in | cut | 为终极攻击做情绪和视觉铺垫。 |
| 6 | 10.2–12.4 | MCU | static | cut | 展现大招释放的爆发力。 |
| 7 | 12.4–14.1 | MS | push in | cut | 具象化攻击的威力和规模。 |
| 8 | 14.1–15.1 | WS | static | cut | 展示受击反馈，闭环动作逻辑。 |

## Prompt templates

### Dash

```text
Wide shot, anime style, {Character A} and {Character B} running towards each other, {Environment setting}, high speed, dynamic angle, high contrast.
```

### Clash

```text
Medium close up, side view, {Character A} and {Character B} clashing fists rapidly, motion blur, action lines background, anime combat style.
```

### Power-up

```text
Close up, low angle, {Character A} angry expression, glowing {Primary VFX color} aura, powering up, intense lighting, anime style.
```

### Blast

```text
Medium shot, enormous glowing {Primary VFX color} energy wave shooting forward, {Environment setting}, high impact, anime VFX.
```

## QA checklist

- Transitions from wide to close match the action points.
- Aura and energy colors remain consistent across shots.
- Motion blur or speed lines are visible in melee shots.

## Pitfalls

- AI generating heavily distorted limbs during fast combat.
- Inconsistent character outfits between wide and close shots.
- Lack of spatial logic between the attack direction and hit feedback.

## Likely tools

Midjourney (Niji 6), Seedance — 使用 Midjourney Niji 生成分镜关键帧 -> 导入图生视频工具生成动作和特效 -> 剪辑软件中严格对齐节奏硬切拼接。 (confidence: high)

## Open questions

- 具体的图生视频底层模型（可能是Kling, Pika或Runway）
- 原片是否有定制的BGM用于辅助剪辑踩点


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
