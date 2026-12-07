---
name: power-walk-reaction-edit
description: "生成并剪辑主角霸气登场与反派震惊反应的对比序列。适用于短剧中的'打脸'或'王者归来'桥段。"
---

# AI短剧气场登场与反应剪辑技法

通过前景遮挡转场与低视角慢动作推轨，结合群像震惊反应，营造强烈的戏剧反差与主角登场压迫感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要表现主角强势回归
- 需要制作短剧高潮打脸片段
- 想营造霸气登场的压迫感

## Inputs

- 主角形象描述
- 反派/配角形象描述
- 场景设定（如办公室、宴会厅）

## Workflow

1. 生成前景遮挡的转场起幅视频。
2. 生成主角得势或入场的全景视频。
3. 生成低视角主角慢动作特写视频。
4. 生成多个配角/反派的震惊反应特写视频。
5. 按'入场 -> 特写 -> 群像反应 -> 反派特写'的节奏进行剪辑。

## Techniques

- **前景遮挡无缝转场**：安排一个大体积物体（如抱箱子的人物）在前景横穿镜头，在画面被完全遮挡的几帧内剪辑到下一组镜头。（见镜头 1, 2）
- **低机位慢动作气场步**：生成主角正面向镜头走来的素材，提示词中强调低视角（low angle）和慢动作（slow motion），剪辑时进一步放慢速度。（见镜头 4）
- **高频反应镜头穿插**：在主角做出关键动作（登场）后，迅速连续切入2-3个不同角色的面部特写（震惊、恐惧），停留1-2秒即切走。（见镜头 5, 6）

## Structure of the reference

- Format: 3:4, 14 s, 6 shots — 中等节奏，约25剪/分钟
- Hook: 前景人物抱箱离职走过镜头形成自然遮挡，揭示后景男女主得势入场的反差画面。
- Beats: 前景遮挡转场 (Hook) → 反派得势入场 (Setup) → 主角大门开启登场 (Climax) → 低视角慢动作强化压迫感 (Escalation) → 群像与反派震惊反应 (Payoff)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–2.3 | MCU | static | open | 建立离职背景，并利用身体和纸箱作为天然的擦除转场媒介。 |
| 2 | 2.3–7.5 | MS | pull out | wipe | 展示反派/对立角色的得势状态，与前一镜头的落魄形成对比。 |
| 3 | 22.5–23.4 | WS | static | cut | 建立高潮场景的全景空间，交代主角入场的位置关系。 |
| 4 | 23.4–25.4 | MS | push in | cut | 利用低机位和慢动作极大地强化主角的气场和压迫感。 |
| 5 | 25.4–27.3 | MS | static | cut | 通过侧面描写（配角反应）烘托主角登场的震撼效果。 |
| 6 | 27.3–28.7 | MCU | static | cut | 完成“打脸”的叙事闭环，释放观众的情绪爽点。 |

## Prompt templates

### Subject Power Walk

```text
Low angle shot, {protagonist_description} walking confidently towards the camera, slow motion, imposing atmosphere, {setting} background, cinematic lighting.
```

### Shocked Reaction

```text
Medium close up, {antagonist_description} looking extremely shocked and stunned, eyes wide open, {setting} background.
```

## QA checklist

- 主角登场是否使用了低视角？
- 是否包含至少两个不同的震惊反应镜头？
- 反应镜头的剪辑节奏是否紧凑（单镜头不超过2秒）？

## Pitfalls

- 反应镜头时间过长，导致情绪拖沓。
- 主角登场镜头机位过高，缺乏压迫感。
- 前后景光影不一致，导致角色像贴图。

## Likely tools

Midjourney, Seedance — Midjourney/SD生成高质量关键帧 -> Seedance图生视频保持一致性 -> CapCut进行变速、转场与卡点剪辑。 (confidence: high)

## Open questions

- 原视频的音频设计（因无音轨无法确认）。
- 慢动作是AI原生生成还是后期软件光流法变速。
- 角色一致性是通过LoRA训练还是垫图实现的。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
