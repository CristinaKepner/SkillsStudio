---
name: macro-bullet-time-orbit
description: "生成带有微距焦点、浅景深和环绕运镜的极慢动作镜头，用于表现超现实格挡或闪避瞬间。"
---

# 子弹时间与微距景深反转

通过极慢动作微距特写与环绕运镜，展现冷兵器劈开子弹的超现实张力与视角反转。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 刻画飞行武器交锋瞬间
- 表现角色极速反应
- 需要强视觉冲击力的动作高潮

## Inputs

- projectile_desc
- subject_desc
- outcome_event

## Workflow

1. 确定飞行物作为视觉焦点
2. 构建包含微距、浅景深、环绕运镜的提示词
3. 生成慢动作视频并检查焦点转换

## Techniques

- **微距子弹时间与景深控制**：1. 生成常规动作起势镜头。2. 用图生视频生成微距特写，提示词强调'shallow depth of field'与焦点位置。3. 结合'orbit camera'提示词，在慢动作中强制AI改变物理视角，实现景深与主客体的反转。（见镜头 2）

## Structure of the reference

- Format: 16:9, 5.63 s, 2 shots — 缓急交错，约21剪/分钟
- Hook: 武僧挥剑动作瞬间定格，紧接子弹破空而来的微距慢动作特写。
- Beats: 动作蓄势 → 微距子弹时间 → 劈弹火花 → 环绕视角反转

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 209.8–210.5 | MCU | static | open | 建立动作起势与人物空间关系。 |
| 2 | 210.5–215.4 | CU | orbit | cut | 呈现高潮动作，通过运镜完成攻防视角的转换。 |

## Prompt templates

### 子弹时间环绕

```text
Macro shot of flying {projectile_desc}, slow motion. Shallow DoF, sharp focus on {projectile_desc}, blurred {subject_desc} in background. {projectile_desc} shatters. Orbit camera to reveal {outcome_event}.
```

## QA checklist

- 焦点是否准确落在飞行物上？
- 是否具有明显的浅景深？
- 环绕运镜是否连贯揭示了新视角？

## Pitfalls

- AI环绕运镜易导致背景空间崩坏
- 飞行物破裂瞬间可能不够清晰，需多次重试或后期辅助

## Likely tools

Midjourney, Kling / Runway Gen-2 — MJ生成关键帧 -> 图生视频（配合运镜与微距提示词） -> 局部重绘或后期特效添加火花 -> 剪辑变速 (confidence: medium)

## Open questions

- 劈开子弹的火花是AI原生生成还是后期VFX特效叠加
- 具体使用的视频大模型版本
- 精确的声音设计层次


## 来源

逆向自一条AI 叙事短片。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
