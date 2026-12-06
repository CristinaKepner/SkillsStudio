---
name: cinematic-combat-sequence
description: "生成具有电影质感、手持运镜和逆光环境的近身肉搏视频片段。适用于表现强烈物理冲突和角色情绪反应。"
---

# 废墟天台双人近身搏击

通过手持动态运镜与近景到特写的衔接，在夕阳逆光下展现强烈的肉搏冲突张力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要生成双人打斗场景
- 需要手持镜头的临场感
- 需要逆光或剪影强化动作张力

## Inputs

- 角色A外观
- 角色B外观
- 战斗环境
- 光线条件

## Workflow

1. 根据环境和光线设定整体视觉基调（推荐高对比逆光）。
2. 生成镜头1（动作爆发）：手持运镜，从两人缠斗推进至受击方特写。
3. 生成镜头2（角力僵持）：中近景，表现双方力量对抗与面部表情细节。
4. 生成镜头3（动作终结）：全景，交代两人倒地或动作结束的空间关系。

## Techniques

- **手持动态跟拍与景别推进**：在提示词中强调“handheld camera”和“push in to close-up”，引导AI在生成连续动作的同时完成从近景到特写的空间压迫感运镜。（见镜头 1）
- **逆光角力氛围塑造**：使用“sunset backlight”配合“grappling, arms locked”的动作描述，利用逆光强化角色肢体轮廓，放大僵持状态的视觉张力。（见镜头 2）

## Structure of the reference

- Format: 2.35:1, 14.93 s, 3 shots — 中等节奏，约12剪辑/分钟
- Hook: 手持晃动镜头直切双人天台肉搏，迅速建立冲突。
- Beats: 激烈肉搏 → 受击特写 → 角力僵持 → 扑倒终结

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.2–8.2 | MS | handheld push in | open | 建立物理冲突并展示直接伤害结果。 |
| 2 | 8.2–14.3 | MCU | handheld orbit | cut | 通过力量对抗的僵持状态推高紧张感。 |
| 3 | 14.3–15.1 | WS | pan down | cut | 打破僵持，以爆发动作结束段落。 |

## Prompt templates

### 动作爆发与推进特写

```text
Medium shot of {character_A} and {character_B} fighting intensely in {environment}, one gets punched, camera dynamically pushes in to a close-up of the receiver's bruised face, {lighting_conditions}, cinematic, handheld camera, dust particles.
```

### 僵持角力

```text
Medium close-up of {character_A} and {character_B} grappling in {environment}, arms locked in a tense struggle, intense facial expressions, {lighting_conditions}, cinematic, subtle handheld camera drift.
```

### 扑倒终结

```text
Wide shot of {character_A} tackling {character_B} to the ground in {environment}, dust kicking up, camera pans to follow the action, {lighting_conditions}, cinematic.
```

## QA checklist

- 是否具有明显的手持晃动感？
- 逆光是否突出了人物轮廓？
- 动作连贯性与力量感是否达标？
- 景别是否包含推镜头的特写变化？

## Pitfalls

- 激烈动作易导致AI生成肢体融合或变形。
- 推镜头过程中面部特征可能发生偏移。
- 分镜间角色一致性难以保持，需固定种子或使用相同参考图。

## Likely tools

Seedance (已知), Midjourney (可能的垫图来源) — 大概率先生成高质量的对峙起始帧，再输入图生视频模型，附加强烈的运镜和动作提示词生成动态。 (confidence: medium)

## Open questions

- Seedance平台具体调用的底层模型未知。
- 是否使用了Video-to-Video进行动作控制无法确认。
- 原视频无声，无法反推实际的视听节奏设计。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
