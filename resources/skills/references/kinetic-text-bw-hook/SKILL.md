---
name: kinetic-text-bw-hook
description: "通过纯色卡点递进展示核心数字，转接黑白口播与空镜建立专业信任感的开头结构。用于知识分享、教程类短视频。"
---

# 卡点数字大字报与黑白纪实钩子

视频通过高对比度的纯色大字报递进抛出吸睛数字，随后快速切入黑白画面的口播与工作台，以强烈的视觉反差建立专业与真实感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作干货教程开头
- 需要数字钩子吸引注意力
- 提升视频专业纪实感

## Inputs

- core_number
- pain_point_title
- narrator_video
- workspace_b_roll

## Workflow

1. 创建文字序列：白底黑字展示 {core_number} 第一部分，黄底红字展示第二部分，黑底白字展示完整数字，单张持续约0.8秒。
2. 在黑底画面后半段，动画呈现 {pain_point_title} 充满屏幕。
3. 切入讲述者实拍片段 {narrator_video} 并添加黑白滤镜。
4. 切入环境空镜 {workspace_b_roll}，同样应用黑白滤镜。
5. 在黑白素材上添加居中、粗体、与语音同步的逐字字幕。

## Techniques

- **递进式数字钩子**：将核心数据拆分为三段，使用高对比度纯色背景图（白、黄、黑），配合音频节拍每0.8-1秒切换一张，逐步拼出完整数字。（见镜头 1, 2, 3）
- **黑白纪实风格反差**：在色彩强烈的文字钩子后，突然切入应用了高对比度黑白滤镜的真人实拍口播与环境空镜，利用色彩断崖建立严肃、纪实的专业感。（见镜头 4, 5）

## Structure of the reference

- Format: 9:16, 6.96 s, 5 shots — 快节奏，约43次剪辑/分钟
- Hook: 前两秒利用高饱和的白、黄纯色背景快速切换，将一个具体的金钱数字拆解展现，制造悬念抓住眼球。
- Beats: 数字递进悬念 → 引出核心主题 → 黑白人物背书 → 工作台空镜证实

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 4.8–5.6 | CU | static | open | 引发对数字的悬念。 |
| 2 | 5.6–6.6 | CU | static | cut | 推进悬念，色彩反差刺激视觉。 |
| 3 | 6.6–10.1 | CU | static | cut | 揭示完整数字并点明视频核心痛点主题。 |
| 4 | 10.1–10.9 | MCU | static | cut | 引入讲述者，黑白画风营造纪实感与信任感。 |
| 5 | 10.9–11.8 | WS | static | cut | 展示工作环境，侧面印证专业身份。 |

## Prompt templates

### text_graphics

```text
Sequence of minimalist solid background graphics: 1. White with '{part1}', 2. Yellow with '{part2}', 3. Black with '{core_number}' and '{pain_point_title}'.
```

### bw_filter_captions

```text
Apply high-contrast black and white filter. Add center-aligned, bold sans-serif caption: '{caption_word}'.
```

## QA checklist

- 前三个画面色彩是否有强对比且切换节奏快？
- 数字是否悬念递进呈现？
- 实拍画面是否已转为清晰的黑白单色调？
- 字幕是否居中且逐字跟随？

## Pitfalls

- 文字卡片停留时间过长导致拖沓
- 黑白滤镜缺乏对比度显得画面灰暗
- 空镜与口播内容毫无关联

## Likely tools

CapCut, Premiere — 在剪辑软件中制作纯色背景与文字动画，导入实拍素材添加黑白滤镜，最后生成居中单字字幕。 (confidence: high)

## Open questions

- 原帖提及的'鸭嘴兽'AI形象未在此片段中出现，无法确认具体AI工具的使用位置。
- 具体的背景音乐节奏与音效设计仅为根据画面的推测。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
