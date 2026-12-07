---
name: overhead-doodle-monologue
description: "制作俯拍视角的自白视频，人物躺在纹理背景上讲述，配合动态弹出的粗体字幕和手绘图形排版，将口述内容视觉化，增强吸引力。"
---

# 草地俯拍自白与动态涂鸦排版

通过独特的草地俯拍视角和手绘风格动态排版，将口述内容转化为沉浸式视觉体验。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作观点分享或科普短视频
- 需要打破常规站立口述的单调感
- 希望通过创意排版提升视频质感

## Inputs

- 讲述文案
- 背景纹理描述
- 主角特征
- 核心要点关键词

## Workflow

1. 提取文案关键词和结构化要点。
2. 生成主角躺在指定背景上的俯拍静帧，头部周围留白。
3. 驱动图像生成带有微动作的说话视频。
4. 录制配音并对齐口型。
5. 根据语音节奏添加粗体动态字幕。
6. 为要点制作手绘图形边框，设计动画依次出现。

## Techniques

- **动态跟随字幕**：提取讲述关键词，使用粗体无衬线字体，在人物发言瞬间让文字在头部周围空白处快速弹出，微调字号和位置增加错落感。（见镜头 1, 2）
- **抽象概念手绘视觉化**：在后期软件中添加手绘风格的白色线条和边框。当讲述结构化内容时，让人物预留手势，后期将涂鸦方块贴合手势依次弹出。（见镜头 2, 3）
- **沉浸式俯拍构图**：摄像机固定在人物正上方。人物平躺，利用纹理丰富的背景填满画面，直视镜头讲述，打破常规站立视角的沉闷。（见镜头 1, 2, 3）

## Structure of the reference

- Format: 9:16, 14 s, 3 shots — 节奏适中，主要依靠画面内丰富的文字和图形动画推动视觉变化。
- Hook: 独特的俯拍视角下人物直视镜头，配合首秒弹出的粗体文字，迅速抓住注意力。
- Beats: 俯拍自白钩子 → 抽象概念引入 → 核心要点拆解

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–7.0 | MS | static | open | 建立场景基调，用动态文字吸引注意力。 |
| 2 | 16.4–19.7 | MS | static | cut | 引入核心概念，用手绘图形增加画面趣味。 |
| 3 | 19.7–23.4 | MS | static | cut | 视觉化呈现四个核心支柱，结构清晰且互动性强。 |

## Prompt templates

### 俯拍静帧生成

```text
Overhead top-down shot of {subject_description} lying on {background_texture}, looking directly at the camera. Empty space around the head for text. Natural lighting, high details.
```

## QA checklist

- 是否为纯正的俯拍视角？
- 动态文字是否与语音节奏精准对齐？
- 手绘图形是否清晰并增强了内容的结构感？

## Pitfalls

- 人物面部过暗或受背景反光影响
- 文字弹出太快导致阅读困难
- 排版元素过多遮挡面部表情

## Likely tools

Midjourney, Runway Gen-2 / Kling, CapCut / After Effects — 先用Midjourney生成俯视构图静帧，导入AI视频模型生成微动和口型同步视频，最后在剪辑软件中添加动态字幕和手绘动效。 (confidence: medium)

## Open questions

- 原始音频的语速与音效设计
- 具体使用的视频生成或口型同步模型
- 手绘涂鸦是AI生成还是纯后期素材


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
