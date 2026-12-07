---
name: ai-tutorial-packaging-technique
description: "制作极具专业感和节奏感的干货教程视频。通过画中画景深切换、大字动效与实操录屏交替，抓住观众注意力，适用于工具推荐、知识分享场景。"
---

# AI实操教程包装与景深切换技巧

通过前置设备的浅景深切换、居中大字动效与界面录屏交替，打造高专业度与快节奏的教程短片。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想做一条AI工具的教程短片
- 帮我包装一个专业感强的干货分享视频
- 如何让我的口播解说视频不枯燥

## Inputs

- 教程主题与讲解文案
- 需展示的软件/工具界面
- 主讲人物及场景设定

## Workflow

1. 拆解输入文案，提取核心关键词（1-2个词/句）用于画面中央大字显示。
2. 设计3-4个多视角的解说机位（包含带前景手机的画中画视角、正面直视视角）。
3. 生成对应机位的高清视频素材，强调浅景深与电影感光影。
4. 准备工具界面的屏幕录制片段（如界面滑动、文本输入）。
5. 按照紧凑节奏穿插剪辑解说画面与录屏画面，叠加居中大字与相机UI元素。

## Techniques

- **虚实景深切换**：在画面前景放置手机或监视器，通过AI提示词或后期模糊，实现对焦在屏幕内画面与背景真实人物的景深对比。（见镜头 1, 3）
- **极简大字排版**：将口播文案精简为单个词汇，使用极粗字体居中放置在画面视觉中心，配合节拍快速闪现。（见镜头 1, 2, 4, 5, 6, 7）
- **录屏与实拍交替**：将人物讲解（或伪实拍）片段与纯软件UI的屏幕录像剪辑在一起，增强视频的“教程干货”属性。（见镜头 5, 6, 7）

## Structure of the reference

- Format: 9:16, 15.36 s, 7 shots — 紧凑明快，约27切/分钟
- Hook: 前3秒利用前景手机屏幕与后景人物的虚实对焦切换，配合居中大字迅速抓住眼球并抛出痛点。
- Beats: 痛点与场景引入 → 多机位解说展示 → 实操界面与提示词揭秘

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–1.3 | MS | push in | open | 建立画中画层次感，抛出话题。 |
| 2 | 1.3–2.6 | MS | static | cut | 展示工作场景的切换。 |
| 3 | 2.6–3.6 | CU | static | cut | 强化拍摄设备与专业感。 |
| 4 | 3.6–4.9 | MS | static | cut | 直接对话观众，增强说服力。 |
| 5 | 11.0–14.4 | CU | pull out | cut | 从软件界面过渡到人物解说。 |
| 6 | 14.4–16.6 | CU | static | cut | 展示具体软件操作与素材池。 |
| 7 | 16.6–21.2 | CU | static | cut | 干货揭秘，提供可复用的提示词价值。 |

## Prompt templates

### 画中画景深机位

```text
Close up of a smartphone on a tripod showing a recording interface, the {subject} is in the blurred background, {setting}, cinematic depth of field, studio lighting.
```

### 直视解说机位

```text
Medium shot of a {subject} talking directly to the camera, gesturing with hands, {setting} background, professional softbox lighting, photorealistic.
```

## QA checklist

- 前3秒是否包含具有吸引力的景深或视角切换？
- 居中文字是否足够简练、字号是否够大？
- 视频后半段是否有效穿插了实际界面的操作演示？

## Pitfalls

- 文字提炼不够，满屏长句导致观众阅读困难。
- 实景生成素材与UI录屏片段色彩割裂，缺乏统一的包装元素（如相框UI）。

## Likely tools

Midjourney, Kling / Runway Gen-3, CapCut — 先用MJ生成各机位高质量人物静帧，导入视频大模型生成微动视频，录制真实或仿制的UI界面，最后在剪辑软件中加特效字与边框。 (confidence: high)

## Open questions

- 原视频的具体音频轨道和口播细节
- 使用的具体图生视频模型（Kling、Runway或其他）
- 手机画中画效果是纯AI一次生成还是后期绿幕合成


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
