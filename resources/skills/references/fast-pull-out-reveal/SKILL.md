---
name: fast-pull-out-reveal
description: "从极近的特写镜头快速拉远，揭示主体所处的宏大或出人意料的环境及动作，用于制造视觉冲击和强烈的空间反差感。"
---

# 极速拉远揭示 (Fast Pull-out Reveal)

通过从人物面部特写极速拉远镜头，瞬间揭示宏大的场景与激烈的动作，制造强烈的视觉冲击和叙事张力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要制造悬念后迅速揭示全貌
- 想要强调人物情绪与宏大环境的对比
- 需要一个极具视觉冲击力的开场

## Inputs

- subject_detail (特写的主体细节或情绪表现)
- action (拉远后主体正在进行的动作)
- environment (拉远后揭示的广阔或反差环境)

## Workflow

1. 构思起始特写画面，确保其具有足够的情绪张力或悬念感。
2. 设计拉远后的全景画面，环境需与特写形成对比、补充说明或带来意想不到的转折。
3. 组合提示词，严格遵循“特写起始 -> 快速拉远 -> 全景揭示”的语法结构。
4. 生成视频，并检查运镜是否流畅以及拉远后画面是否崩坏。

## Techniques

- **特写拉远揭示 (Pull-out Reveal)**：在视频生成提示词中，明确定义画面的起始状态为极度特写（Extreme Close-up），并强制加入动态运镜指令（如 Fast pull out to reveal / Zoom out rapidly），最后详细描述拉远后需要呈现的全景环境和主体动作。（见镜头 1）

## Structure of the reference

- Format: 9:16, 10.03 s, 1 shots — 一镜到底，无剪辑
- Hook: 满是泥污和战火痕迹的士兵面部极度特写，表情狰狞，瞬间抓住观众注意力。
- Beats: 情绪特写 → 极速拉远 → 环境揭示 → 动作爆发

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–10.0 | ECU to MS | fast pull out | open | 先声夺人建立情绪，随后通过运镜交代宏大且危险的战场环境，完成从微观到宏观的叙事跳跃。 |

## Prompt templates

### text-to-video-prompt

```text
Cinematic shot, starts with an extreme close-up of {subject_detail}, fast camera pull out to reveal {action} in a {environment}, highly detailed, dramatic lighting, 8k resolution.
```

## QA checklist

- 视频的首帧是否是紧凑的特写？
- 镜头是否执行了明显且快速的拉远（Zoom out / Pull out）动作？
- 拉远后的画面是否清晰、合理地展示了预期的环境和动作？

## Pitfalls

- AI 模型可能忽略拉远指令，仅在特写范围内产生微小运动（需强化提示词权重或更换模型）。
- 拉远过程中主体发生严重的形变或物种突变（AI生成常见的一致性问题，需多次重试）。
- 拉远速度过慢，导致画面拖沓，失去“揭示”的冲击力。

## Likely tools

Runway Gen-3 Alpha, Kling — 可能是图生视频（以特写面部图像作为首帧，输入提示词要求拉远），或者是纯文生视频（依赖模型对强烈运镜指令的理解）。 (confidence: medium)

## Open questions

- 不确定是纯文生视频还是由一张特写图片作为首帧生成的图生视频。
- 具体使用的视频大模型（Runway Gen-3 和可灵目前都能做到这种程度的运镜）。
- 原视频的音频设计（由于无音频轨，只能根据画面推测）。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
