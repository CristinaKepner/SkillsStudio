---
name: minimalist-text-cta-sequence
description: "设计一套适用于短视频结尾的高转化率极简文字卡片，通过强反差背景跳切和超大粗体字，引导观众评论并触发自动化链接回复。"
---

# 极简高转化CTA字卡序列

通过高对比度的极简纯文本字卡配合明确的指令，引导观众评论并向长视频平台引流。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 视频需要一个强有力的结尾呼吁（CTA）
- 希望通过评论特定关键词来发放资料或链接
- 需要为主账号或长视频平台引流时

## Inputs

- 引流目的地 (如YouTube, B站, 公众号)
- 交付的具体价值 (如完整版, 模板库, 拆解)
- 评论区触发关键词 (如ZACK, 资料, LINK)

## Workflow

1. 分析输入参数，构建两步走策略：首先告知去哪里看【交付的具体价值】，其次告知在此处如何获取链接。
2. 生成第一屏画面文案配置：设定为浅色背景+深色字体，文案强调【交付的具体价值】与【引流目的地】。
3. 生成第二屏画面文案配置：设定为深色背景+浅色字体，文案强调执行动作“评论【触发关键词】以获取链接”。
4. 制定视觉排版规范：要求使用全大写/超大粗体/无衬线字体，字间距紧凑，分行排列，居中对齐占满重心区域。

## Techniques

- **高反差黑白字卡切换**：1. 准备两段CTA文案，第一段为去向（如：看完整版去YT），第二段为行动（如：评论XX获取链接）。
2. 第一张字卡使用浅色背景配深色文字；第二张字卡使用深色背景配浅色文字。
3. 在剪辑软件中硬切这两张字卡，利用瞬间的明暗反差刺激视觉。（见镜头 1, 2）
- **极简指令型排版**：1. 弃用任何复杂的背景或花哨的动画。
2. 选择最粗的无衬线字体，字号调整到几乎顶住屏幕左右边缘（留出安全区即可）。
3. 将长句截断为2-3行，每行仅保留最核心的动词或名词（如COMMENT, FULL BREAKDOWN）。（见镜头 1, 2）

## Structure of the reference

- Format: 9:16, 6.2 s, 2 shots — 慢速，约10次剪辑/分钟
- Hook: 画面瞬间跳切至纯色背景与超大粗体字，用极简的视觉反差打破常规视频画面，强制集中注意力。
- Beats: 跨平台引流指示 → 评论区互动指令

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 41.8–44.7 | CU | static | open | 明确告知观众去哪里可以观看完整版或深度内容。 |
| 2 | 44.7–48.0 | CU | static | cut | 提供低门槛的互动方式（评论特定词），便于利用自动化工具（如ManyChat）发放链接，推高互动率。 |

## Prompt templates

### cta_copy_generation

```text
Create a punchy, 2-part textual CTA for a short video. Part 1 informs the viewer where to find the {value_prop} on {destination}. Part 2 asks them to comment '{keyword}' to get the link directly. Format the text to be split into 2-3 lines per part, using only essential uppercase words (max 4 words per line) suitable for massive, bold fonts on screen.
```

## QA checklist

- 文案是否足够简短，能够以超大字号完整显示在9:16屏幕的中间？
- 两步指令是否分为明暗对比的两张卡片？
- 触发词（keyword）是否醒目且容易输入？

## Pitfalls

- 在一屏内塞入过多的文字，导致不得不缩小字号，失去视觉冲击力。
- 选用了花哨的字体或添加了复杂的背景动画，分散了观众对CTA指令的注意力。
- 触发关键词设置得太复杂或容易拼写错误，导致自动回复无法触发。

## Likely tools

CapCut, Premiere Pro, After Effects — 无需AI生成，完全是在常规剪辑软件中利用文本工具（Text Tool）和图形层（Solid layers）排版完成的硬切序列。 (confidence: high)

## Open questions

- 无法确定字卡切换时是否有细微的动画（如缓慢放大或弹性缩放），由于是关键帧分析，看起来像是硬切（Hard Cut）。
- 因为音频无法听见，不确定背景是否带有能增加紧张感的环境音效或鼓点节拍。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
