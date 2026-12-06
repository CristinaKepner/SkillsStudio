---
name: cinematic-theatrical-montage
description: "Creates a tense, theatrical video sequence by alternating symmetrical, high-contrast backlit stage shots with rapid, violent macro inserts. Trigger when user asks for an oppressive, dramatic, or operatic visual style."
---

# 剧场感高反差叙事蒙太奇

结合舞台化构图、高反差逆光特写与暴力闪剪，营造极致压迫感与戏剧张力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- I want a dramatic, dark showdown.
- Make an operatic villain introduction.
- Create a tense execution montage.

## Inputs

- subject (e.g., a villain, a judge)
- environment (e.g., a dark theater, an empty cathedral)
- insert_action (e.g., glass shattering, blood in water)

## Workflow

1. Generate a slow, upside-down macro shot to set an eerie tone.
2. Establish the {environment} with a symmetrical wide shot of the {subject} using stark top/backlight.
3. Insert 1-2 rapid, dark close-ups showing {insert_action}.
4. Return to the wide shot of the {subject} to re-establish control.
5. End with an extreme close-up of the {subject} obscured in shadow with bright rim light, culminating in an emotional peak.

## Techniques

- **剧场式逆光轮廓塑造**：将主光源置于主体正后方或正上方，关闭正面补光，使主体面部陷入阴影，仅留明亮的边缘轮廓。（见镜头 3, 6, 7）
- **微距倒置运镜**：使用微距特写起幅，在拉出镜头的同时沿Z轴旋转180度，打破常规重力感知。（见镜头 1）
- **时空穿插蒙太奇**：在连续的舞台场景中，快速插入1秒以内的异空间动作（如水下），随后硬切回舞台。（见镜头 3, 4, 5, 6）

## Structure of the reference

- Format: 16:9, 21.06 s, 7 shots — 约20剪/分钟，快慢交替
- Hook: 灰烬覆盖的死者面部特写，镜头缓缓拉出并翻转，瞬间奠定诡异基调。
- Beats: 悬念引入 → 权力展示 → 暴力闪剪 → 情绪爆发与转场

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 35.0–41.4 | ECU | pull out | open | 制造视觉奇观与死亡悬念。 |
| 2 | 41.4–42.4 | WS | pull out | cut | 展示角色的绝对统治力。 |
| 3 | 59.4–62.9 | WS | static | fade | 赋予行刑或仪式强烈的剧场感。 |
| 4 | 62.9–63.5 | MCU | static | cut | 快速交代物理结果（落水）。 |
| 5 | 63.5–64.2 | CU | static | cut | 暴力元素的直观展现。 |
| 6 | 64.2–68.0 | WS | static | cut | 将暴力动作接回仪式化场景，强化冷酷感。 |
| 7 | 68.0–73.0 | ECU | static | cut | 情绪顶点爆破，无缝衔接时空跳跃转场。 |

## Prompt templates

### establishing_backlight

```text
Symmetrical wide shot of {subject} in {environment}, strong volumetric backlight, face hidden in shadows, dramatic operatic lighting, cinematic.
```

### violent_insert

```text
Macro close-up of {insert_action}, dark and moody, high contrast, high speed photography.
```

### rimlight_climax

```text
Extreme close up of {subject}'s face, pitch black shadow on face, very bright rim light highlighting the silhouette, intense expression, dark cinematic tone.
```

## QA checklist

- Are the stage shots perfectly symmetrical?
- Is the subject primarily lit from behind/above?
- Are the action inserts less than 1 second long?

## Pitfalls

- Overlighting the subject's face, destroying the silhouette effect.
- Making the action inserts too long, losing the jarring montage pace.

## Likely tools

Midjourney, Runway Gen-2, CapCut — Midjourney生成高一致性美术资产（如白衣军团、剧场），导入视频模型生成细微动作，在剪辑软件中完成高频硬切与音效匹配。 (confidence: high)

## Open questions

- 无法确定具体的音频设计细节（配乐类型、音效层级）。
- 无法确切得知是使用图像到视频(I2V)还是纯文本到视频(T2V)流程。


## 来源

逆向自一条AI 叙事短片。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
