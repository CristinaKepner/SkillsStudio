---
name: dynamic-typography-reel
description: "为口播视频添加3D空间遮挡文字、黑白红强烈色彩反差以及波点转场的包装技能，提升视觉冲击力。"
---

# 动态排版播客切片

通过全彩与黑白的强烈色彩对比以及空间感三维动态排版，提升单调口播视频的视觉张力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要包装单调的播客/口播切片
- 想给演讲视频增加动态大字号字幕
- 制作带有强烈色彩反差的短视频

## Inputs

- 一段人物口播视频
- 对应的关键文案内容

## Workflow

1. 提取视频人物蒙版（Mask），分离前后景。
2. 根据文案时间轴，在背景层与人物层之间插入基础排版文字。
3. 选取情绪高昂的片段，将该段视频去色，并将文字改为亮红色且置于顶层。
4. 在色彩切换处应用半调/波点转场效果。
5. 检查文字出现节奏是否与语音完美咬合。

## Techniques

- **3D空间感动态排版**：使用后期软件（如AE）将人物主体抠像（Roto）分离为独立图层。将文字图层放置在背景层之上、人物层之下，制作缩放和出现动画。（见镜头 1）
- **黑白与红单色反差**：将视频片段去色（Desaturate）为黑白，并在画面最上层叠加高饱和度的鲜红色文字，形成视觉焦点。（见镜头 2, 3）
- **半调波点转场**：在黑白与全彩画面的交接处，添加半调（Halftone）或网点特效作为过渡动画，增加设计的波普艺术感。（见镜头 4）

## Structure of the reference

- Format: 9:16, 25.5 s, 4 shots — 极慢（依靠画面内部包装维持节奏，而非剪辑）
- Hook: 暖色调画面中，纯色背景上凭空出现带有景深感的巨大白色文字，紧跟人物演讲节奏。
- Beats: 3D文字空间钩子 → 黑白画面反差铺垫 → 红字情绪递进 → 波点转场回归全彩

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–7.0 | MCU | static | open | 建立场景，通过空间感文字抓住注意力。 |
| 2 | 7.0–16.0 | MCU | static | cut | 制造强烈的视觉反差，强调核心文案。 |
| 3 | 20.0–24.2 | MCU | static | cut | 延续黑白红的情绪铺垫。 |
| 4 | 24.2–29.5 | MCU | static | halftone wipe / cut | 视觉释放，回归现实色彩完成段落。 |

## Prompt templates

### base_video_generation

```text
A {subject_description} sitting on a chair against a solid {background_color} background, talking enthusiastically, soft studio flat lighting, 4k.
```

## QA checklist

- 3D文字是否被人物自然遮挡且边缘无毛边？
- 黑白画面中的红字是否足够显眼？
- 文字卡点是否准确？

## Pitfalls

- 原始视频背景过于杂乱，导致抠像边缘闪烁。
- 文字选用了纤细或带衬线的字体，失去力量感。
- 排版动画过于复杂，分散了对人物表达的注意力。

## Likely tools

After Effects (用于抠像与排版), CapCut (用于基础剪辑) — 极大概率为实拍视频（或高保真AI视频）输入 -> 后期软件精细抠像分层 -> 添加文字层与颜色映射（LUT/去色） -> 渲染输出。 (confidence: high)

## Open questions

- 原视频是否完全由AI生成，还是实拍加后期。
- 具体的波点转场使用的确切预设或插件。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
