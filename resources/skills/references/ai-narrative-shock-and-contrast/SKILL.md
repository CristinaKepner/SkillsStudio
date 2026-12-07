---
name: ai-narrative-shock-and-contrast
description: "生成带有强烈视听反差和突发事件的动画短片。适用于用户想要制作包含“喜剧惊吓”、“虚实结合过渡”或“突发动作转折”的叙事视频。"
---

# AI叙事短片：喜剧冲突与反差视听

通过夸张的形变、虚实结合的特效与突发的视听冲击，构建极具戏剧张力的反转叙事。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 想做带有反转的搞笑动画
- 需要制作AR/VR概念视频
- 希望视频有极强的视觉冲击力

## Inputs

- 主角形象
- 日常场景
- 突发危机场景
- 特效类型（如AR毛刺或流体爆发）

## Workflow

1. 设计对比强烈的日常与危机场景，并在关键帧中体现角色的极端情绪变化。
2. 生成包含虚拟元素的过渡镜头，提示词中加入'hologram, glitch effect'。
3. 设计突发冲击镜头，利用'sudden blurred object entering frame, massive fluid burst'等词引导动作。
4. 在剪辑中加入硬切（Hard Cut）和画面抖动以强化物理冲击感。

## Techniques

- **情绪跳切与夸张形变**：将人物的日常动作与极具威胁的幽闭环境（如电梯）进行硬切，通过放大的瞳孔、僵硬的肢体等夸张表现制造戏剧反差。（见镜头 1）
- **虚拟现实无缝转场**：利用Glitch（毛刺）特效让画面中的虚拟元素消失，同时人物做出现实中的连贯动作（如伸手摸口袋），在逻辑上完成虚实交接。（见镜头 2）
- **突发性视觉冲击**：在低动态场景中，毫无征兆地从画外引入快速运动的物体击打焦点，配合夸张的流体粒子特效和镜头剧烈晃动。（见镜头 3）

## Structure of the reference

- Format: 16:9, 21.51 s, 3 shots — 节奏紧凑，充满突发性动作与场景硬切
- Hook: 将角色买热狗的日常瞬间与电梯遇险的惊恐状态进行无缝跳切，迅速抓住眼球。
- Beats: 日常铺垫与突发冲突 → 虚幻世界向现实过渡 → 极致反转与流体视觉冲击

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 24.0–32.0 | MS | static | open | 建立角色的倒霉人设，利用强烈的反差制造喜剧效果。 |
| 2 | 176.0–181.5 | MCU | push in | cut | 交代世界观设定，展示虚拟与现实的无缝转换。 |
| 3 | 400.0–408.0 | MS | static | cut | 制造极度震撼的剧情转折，用夸张的暴力美学打破预期。 |

## Prompt templates

### 极端情绪反差

```text
3d animated style, {character_description} cornered in {claustrophobic_environment}, holding {everyday_object}, extremely terrified expression, wide eyes, facing {threat_description}, cinematic lighting.
```

### AR虚实过渡

```text
3d animated style, {character_description} wearing tech glasses walking in {environment}, a cute {virtual_creature} floating nearby, {virtual_creature} is glitching and pixelating, neon lighting.
```

### 突发物理冲击

```text
3d animated style, {character_description} kneeling in {dim_environment}, suddenly hit by {striking_object} from out of frame, massive exaggerated burst of {fluid_type}, dynamic camera angle.
```

## QA checklist

- 角色的情绪变化是否足够夸张且具有对比性？
- 虚拟元素的消失是否有特效与人物动作的合理承接？
- 突发冲击镜头的爆发力是否足够，是否有强烈的视觉反馈？

## Pitfalls

- 动作幅度太小，导致转折平淡无奇。
- 特效缺乏后期处理，看起来像生成错误而不是刻意的设计。

## Likely tools

Midjourney, Runway Gen-3 / Sora, After Effects — Midjourney生成一致性风格关键帧 -> AI视频模型生成动态 -> AE叠加Glitch毛刺、流体爆发特效及镜头抖动。 (confidence: medium)

## Open questions

- 具体使用的视频大模型未知，可能是Sora或Gen-3。
- 流体爆发和毛刺效果是纯AI生成还是后期合成无法完全确定。
- 具体的音效设计（原视频音频极小，多为推测）。


## 来源

逆向自一条AI 叙事短片。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
