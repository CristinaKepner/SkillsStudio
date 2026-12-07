---
name: scale-contrast-power-reveal
description: "渲染角色力量觉醒的视觉组合技：长推镜头至面部特写积聚能量，随后极速切至超远景展示巨型特效实体与冲击波。适用于超能力觉醒或神明降临场景。"
---

# 极速缩放力量觉醒

利用缓慢推脸特写到宏大远景的极速切换，结合巨型特效实体，营造极具冲击力的超能力觉醒高潮。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要表现角色力量大爆发
- 展示巨型召唤物或法相
- 营造强烈的视觉压迫与比例反差

## Inputs

- character_description
- environment
- vfx_color
- giant_entity_description
- attack_type

## Workflow

1. 生成推镜头起手式：角色在环境中施法，镜头缓慢推至眼部特写，增加局部发光。
2. 生成全景揭示：极大视角切入，展示角色背后的巨型能量实体，确立比例反差。
3. 生成动作收尾：巨型实体或角色释放放射状AOE技能，击退杂兵。

## Techniques

- **极速比例反差剪辑**：将推至极特写（眼部）的缓慢镜头，直接硬切至包含极小人物与极庞大背景实体的超远景镜头，制造视觉失重感。（见镜头 1, 2）
- **递进式局部发光**：在长推镜头中，让发光特效从肢体末端（手指）转移至躯干（额头），最后汇聚于双眼，引导视线并强化能量注入感。（见镜头 1）
- **巨型幻象叠加清场**：在远景画面背景叠加半透明的巨型法相，前景中心使用放射状冲击波特效击退群演，形成多层次的空间压迫。（见镜头 2, 3）

## Structure of the reference

- Format: 16:9, 11.8 s, 3 shots — 慢速推进转急速爆发
- Hook: 指尖亮起紫光，镜头开始不可抗拒地向角色面部缓慢推进。
- Beats: 能量积聚 → 比例反差揭示 → 爆发清场

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 3.4–11.3 | MS to ECU | push in | open | 积聚视觉张力，暗示体内能量即将失控。 |
| 2 | 11.3–13.2 | EWS | static | cut | 利用人小景大的极致比例反差，展现角色力量的宏大层级。 |
| 3 | 13.2–15.2 | EWS | static | cut | 完成动作高潮，释放累积的张力。 |

## Prompt templates

### energy_buildup

```text
Medium shot to extreme close up. {character_description} standing in {environment}. Glowing {vfx_color} magical energy building up on their face. Slow camera push in to extreme close up of their glowing eyes. Epic.
```

### scale_reveal

```text
Extreme wide shot. {character_description} standing tiny in the center of {environment}. Behind them, a massive glowing translucent {giant_entity_description} made of {vfx_color} light. Epic scale.
```

### action_payoff

```text
Extreme wide shot. Massive {vfx_color} {attack_type} explosion radiating from {character_description} in {environment}. Enemies are blown away by the shockwave. A giant glowing {giant_entity_description} looms behind.
```

## QA checklist

- 镜头1是否成功推至极度特写
- 镜头2是否呈现了人小景大的极致比例反差
- 特效爆发是否具备向外辐射的动态

## Pitfalls

- 推镜头过快导致情绪铺垫不足
- 远景中角色占比过大，丧失巨型实体的压迫感
- 后期特效过于杂乱遮挡主体剪影

## Likely tools

Midjourney, Yapper, Runway Gen-3, CapCut — Midjourney 生成极特写与超远景基础图；视频模型处理图生视频（缓慢推镜与静止）；后期软件合成闪电特效、光晕及剪辑。 (confidence: medium)

## Open questions

- 原视频是纯AI直接生成还是使用了大量后期AE合成发光与闪电特效
- 音频的具体设计细节


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
