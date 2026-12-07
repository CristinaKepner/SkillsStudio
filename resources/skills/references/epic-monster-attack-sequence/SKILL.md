---
name: epic-monster-attack-sequence
description: "生成一组带有史诗感和压迫感的巨兽攻击视频序列，通过极特写、全景、人类反应和动态前景遮挡构建张力。"
---

# 巨兽攻击压迫感呈现

通过极端尺度对比、大动态跟拍与前景遮挡，展现巨兽袭击的压迫感与史诗感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要展现巨大体型压迫感的战斗画面
- 生成怪兽袭击人类的史诗感镜头

## Inputs

- monster_type
- human_character
- environment
- attack_action

## Workflow

1. 生成{monster_type}局部的极特写镜头。
2. 生成{monster_type}在{environment}中的俯拍全景跟踪镜头。
3. 生成{human_character}的反应特写镜头。
4. 生成倾斜镜头，{monster_type}的肢体快速掠过前景，背景为{human_character}。
5. 生成{monster_type}发动{attack_action}的侧面爆发镜头。

## Techniques

- **极端尺度对切**：将极特写（眼睛/局部）与极远景（全身/环境）直接拼接，利用视觉落差放大巨物的体型压迫感。（见镜头 1, 2）
- **前景遮挡与荷兰角**：倾斜画面打破平衡，同时让巨物的一部分（如翅膀、爪子）贴近镜头快速扫过前景，背景放置参照物（人类）。（见镜头 4）

## Structure of the reference

- Format: 2.33:1, 8.81 s, 5 shots — 紧凑，每分钟约34切，动作导向
- Hook: 巨龙眼睛的极特写，瞬间建立致命威胁与悬念。
- Beats: 威胁建立 → 全景展示 → 人类反应 → 近身掠过 → 致命攻击

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 3.6–5.3 | ECU | static | open | 建立巨兽的细节真实感与压迫性的凝视。 |
| 2 | 5.3–8.2 | EWS | tracking | cut | 交代环境，并用极远景反衬巨兽的体型与速度。 |
| 3 | 8.2–9.5 | CU | slight push in | cut | 提供人类视角的反应，建立对立关系。 |
| 4 | 9.5–10.4 | MS | pan | cut | 利用失衡构图与前景遮挡，制造极强的空间挤压感和速度感。 |
| 5 | 10.4–12.4 | MCU | static | cut | 作为序列的高潮，释放累积的张力。 |

## Prompt templates

### Eye ECU

```text
Extreme close up of a {monster_type}'s eye, highly detailed textures, cinematic lighting, macro lens.
```

### Flight EWS

```text
Overhead tracking shot, a massive {monster_type} moving over {environment}, cinematic wide shot.
```

### Foreground Pass

```text
Dutch angle, tracking shot, a huge part of {monster_type} sweeps past the camera in the extreme foreground, {human_character} in the background.
```

### Attack

```text
Medium close up, side profile of {monster_type} doing {attack_action} across the frame, highly dynamic.
```

## QA checklist

- 景别是否有极大反差（特写与全景交替）
- 是否包含明显的前景遮挡以体现速度与体型
- 是否包含被攻击者的反应镜头

## Pitfalls

- AI生成前景遮挡时容易导致背景人物形变
- 怪兽的外观特征在五个镜头中可能不一致（需控制Seed或使用LoRA）

## Likely tools

Midjourney, Runway Gen-2, Pika — 先生成各景别的高质量关键帧，再使用视频模型进行图生视频，通过Prompt控制运镜（如overhead tracking, dutch angle），最后在剪辑软件中组合。 (confidence: medium)

## Open questions

- 具体使用的视频生成模型
- 带有极强透视和前景遮挡的Shot 4是单纯靠Prompt生成的，还是借助了图片控制技术（如Depth Map）


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
