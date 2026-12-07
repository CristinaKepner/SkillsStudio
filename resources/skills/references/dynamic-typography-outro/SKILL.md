---
name: dynamic-typography-outro
description: "为口播教程添加动态文字排版与手遮镜头结尾。适用于知识分享类视频。"
---

# 网格转场与动态排版教程

通过快节奏的效果展示开场，结合动态排版和手遮镜头完成引人入胜的教程包装。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作软件教程
- 增强口播表现力

## Inputs

- 口播素材
- 文本内容

## Workflow

1. 粗剪口播与演示画面。
2. 提取关键词，添加粗体字幕。
3. 匹配语音节奏，制作文字弹出动画。
4. 截取手遮镜头画面作为视频结尾。

## Techniques

- **动态排版**：将口播文本提取为单字或词组，根据语音节奏逐个打在屏幕上。调整大小、位置（如环绕人物），并添加轻微的缩放关键帧。（见镜头 2, 5）
- **手遮镜头转场**：拍摄时人物将手伸向镜头完全遮挡光线。剪辑时在画面变黑瞬间切出，或配合画面缩小动画用于结尾。（见镜头 6）

## Structure of the reference

- Format: 4:3, 10.93 s, 6 shots — 快节奏，约33剪辑/分钟
- Hook: 开篇直接展示炫酷的网格分割转场效果，配合巨大的动态文字，瞬间抓住眼球。
- Beats: 效果展示 → 引入教程 → 软件展示 → 行动呼吁 → 手遮镜头收尾

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–2.7 | WS | pan | open | 展示最终效果，吸引注意力。 |
| 2 | 2.7–4.3 | MCU | static | cut | 引入教程主题。 |
| 3 | 4.3–5.3 | CU | static | cut | 交代使用的工具。 |
| 4 | 5.3–6.0 | CU | handheld | cut | 展示实操过程。 |
| 5 | 29.5–33.8 | MCU | static | cut | 行动呼吁，引导互动。 |
| 6 | 33.8–34.3 | MCU | static | cut | 干脆利落的结尾。 |

## Prompt templates

### text_anim

```text
生成字幕：内容{text}，字体{font}，动画{animation}，位置{position}。
```

## QA checklist

- 字幕与语音同步
- 文字醒目不遮挡主体
- 结尾转场干脆

## Pitfalls

- 文字过多
- 动画拖沓

## Likely tools

Premiere Pro — 实拍视频 -> Premiere Pro剪辑 -> 添加文字和动画 -> 导出 (confidence: high)

## Open questions

- 具体的背景音乐风格
- 网格分割转场的具体制作步骤（片段中未完整展示）


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
