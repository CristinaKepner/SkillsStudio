---
name: absurd-intrusion-hook
description: "Creates a fast-paced hook featuring a normal scene disrupted by an absurd physical intrusion, followed by an extreme reaction and 3D text tracking."
---

# 荒诞物理侵入转折

用荒诞物理破坏打破日常构图，接极限特写与空间悬浮文字引发好奇。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需制作高完播率开场钩子
- 引出具颠覆性功能的产品
- 追求荒诞幽默的视觉风格

## Inputs

- 日常场景 {setting}
- 荒诞侵入物 {object}
- 悬念文案 {copy}

## Workflow

1. 构建对称居中的日常场景起幅。
2. 设计侵入物破坏场景的动态，添加物理破坏细节（碎片/飞溅物）。
3. 生成人物极度震惊的面部极限特写。
4. 生成侵入物特写空镜，后期合成空间遮挡的悬浮文案。

## Techniques

- **荒诞物理侵入**：在常规全景中突然引入突兀物体破坏场景，必须伴随物理反馈（如飞溅的棉絮）增强真实感。（见镜头 2）
- **空间3D文字排版**：特写拍摄侵入物空镜，后期通过三维摄像机反求植入文字，使文字与侵入物产生遮挡与环绕关系。（见镜头 4）
- **极限反应剪辑**：动作发生后紧接一个极度夸张的面部特写，时长控制在1秒左右。（见镜头 2, 3）

## Structure of the reference

- Format: 4:3, 8.96 s, 5 shots — 快节奏，约33剪/分钟
- Hook: 天降武士刀刺穿沙发，瞬间打破平静日常。
- Beats: 日常铺垫 → 荒诞破坏 → 情绪放大 → 悬念抛出 → 产品过渡

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 3.0–5.3 | MS | static | open | 建立日常场景基调。 |
| 2 | 5.3–6.8 | WS | static | cut | 制造视觉冲击与叙事转折。 |
| 3 | 6.8–7.9 | ECU | static | cut | 放大戏剧冲突与情绪感染力。 |
| 4 | 7.9–9.5 | CU | static | cut | 利用视觉奇观抛出文案悬念。 |
| 5 | 9.5–12.0 | CU | push in | cut | 承接悬念，引出核心产品。 |

## Prompt templates

### setup-and-intrusion

```text
Wide shot, symmetrical composition, a person in {setting}. Suddenly a {object} crashes down, causing flying debris and shock. Vibrant colors, cinematic lighting.
```

### extreme-reaction

```text
Extreme close up of a person's face showing intense shock, eyes wide open. Cinematic lighting, matching {setting} colors.
```

### object-closeup

```text
Close up of the {object} embedded in the {setting}, debris around it, dark background, cinematic lighting, negative space.
```

## QA checklist

- 侵入物是否具有真实的物理破坏反馈？
- 人物情绪特写是否足够极致？
- 特写镜头是否为后期文字留足了干净空间？

## Pitfalls

- 侵入动作缺乏物理互动反馈，显得像劣质贴图。
- 前后镜头色彩断层，失去场景连贯性。

## Likely tools

Midjourney, Runway Gen-2, After Effects — Midjourney生成视觉基调与连贯场景 -> AI视频模型控制局部动态（天降、受惊） -> AE处理3D文字追踪与UI贴图 -> 剪辑软件卡点音效。 (confidence: medium)

## Open questions

- Shot 5的具体画面（无关键帧）
- 精确的音效设计和背景乐曲目
- 视频生成的具体平台（如Sora/Runway/Kling）


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
