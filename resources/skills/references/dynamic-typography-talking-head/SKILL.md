---
name: dynamic-typography-talking-head
description: "为普通口播视频添加巨型动态文字、全屏色块转场和UI化的高亮标签，通过强烈的视觉反差和排版设计提升视频完播率。适用于知识分享、观点输出类内容。"
---

# 动态排版口播包装

通过巨型动态排版、强视觉反差和无缝动作匹配，将普通口播升级为高完播率的视觉大片。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想让枯燥的口播变得更有视觉冲击力
- 帮我做一个带巨大文字特效的短视频
- 需要模仿那种排版很酷的知识博主视频

## Inputs

- 原口播视频素材
- 提取出的核心关键词列表
- 品牌主色调（可选）

## Workflow

1. 分析音频，确定关键词出现的时间戳。
2. 在对应时间点生成巨型无衬线文本，宽度占满屏幕80%以上，持续0.5-1秒。
3. 在段落切换处，插入纯色底色+对比色文字的全屏排版画面作为转场（持续1-2秒）。
4. 在需要解释概念时，叠加带有毛玻璃效果（Frosted glass）的半透明底框和鲜艳的标签（如红色、绿色）。
5. 同步添加匹配的音效提示。

## Techniques

- **巨型动态排版**：1. 提取单句口播的核心词；2. 在剪辑软件中将该词放大至几乎填满屏幕宽度；3. 设置关键帧让文字随读音瞬间出现或伴随缩放动画；4. 叠加快节奏音效。（见镜头 1, 2）
- **视觉图解与UI化包装**：使用剪辑软件的形状工具生成纯色方块或利用模糊特效（Blur）制作毛玻璃背景，置于人像与文字之间，用来高亮特定区域（如安全区演示）。（见镜头 3, 4）
- **无缝动作匹配（变装）**：1. 保持相机绝对静止；2. 录制一遍完整的口播；3. 换装/拿道具后，尽量在相同位置重复刚才的动作和台词；4. 在动作最快的一帧（如手挥过）进行裁切拼接。（见镜头 4）

## Structure of the reference

- Format: 9:16, 22.36 s, 4 shots — 节奏明快，每分钟约10个镜头切换，排版动画与语速紧密贴合
- Hook: 巨型无衬线字体填满屏幕，配合强烈的黑白/彩色对比，瞬间打破常规口播的沉闷感。
- Beats: 巨型文字钩子 → 全屏排版转场 → 色块图示讲解 → 无缝变装演示

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–6.5 | MS | static | open | 强化关键词，用强烈的视觉冲击力留住观众。 |
| 2 | 6.5–8.2 | CU | static | cut | 视觉重置，清晰划分视频章节。 |
| 3 | 8.2–18.0 | MS | static | cut | 直观演示信息层级，避免纯说的枯燥。 |
| 4 | 18.0–22.4 | MS | static | cut | 图解构图安全区，利用无缝变装保持视觉新鲜感。 |

## Prompt templates

### text_overlay

```text
Add bold, sans-serif text '{keyword}' scaled to 80% screen width at timestamp {time}, using {color} against a contrasting background, appearing with a pop animation.
```

### graphic_transition

```text
Create a 1.5s full-screen graphic transition: {bg_color} background with {text_color} bold text '{chapter_title}' and a geometric {accent_color} shape.
```

## QA checklist

- 文字是否足够大，形成了强烈的视觉冲击？
- 排版动画是否与讲话节奏完美对齐？
- 色彩对比是否清晰，有没有使用纯色块或半透明遮罩增强层次感？

## Pitfalls

- 文字显示时间过长或过短，导致无法看清或拖沓。
- 使用的字体太细或花哨，降低了辨识度和现代感。
- 滥用排版导致画面杂乱，没有突出真正的核心词。

## Likely tools

Adobe After Effects (排版与遮罩), CapCut / Premiere Pro (剪辑与音效), Adobe Podcast (可能用于人声增强) — 实拍录制多条素材 -> 剪辑软件中进行多机位或动作匹配粗剪 -> 导入AE或在CapCut高级版中添加巨型排版和色块动画 -> 铺设转场与UI音效。 (confidence: high)

## Open questions

- 具体的排版动画是用AE手动制作还是使用了现成的CapCut/PR模板。
- 是否使用了提词器，以及确切的收音和后期音频处理工作流。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
