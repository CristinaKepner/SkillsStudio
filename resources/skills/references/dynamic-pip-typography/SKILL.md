---
name: dynamic-pip-typography
description: "通过宽白边画中画布局与居中巨型动态文字，将枯燥的口播或屏幕录制素材包装成具有高级感和快节奏的短视频。"
---

# 留白画中画动态排版包装

通过粗体居中文字与大留白画中画布局，将普通口播升级为极具视觉冲击力的快节奏短片。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 素材比较单一需要增加视觉趣味时
- 制作知识分享或幕后揭秘类视频时
- 需要强调核心关键词时

## Inputs

- 主讲人口播视频
- 相关的B-roll或屏幕录制素材
- 口播文案

## Workflow

1. 剪辑口播主干，剔除无声停顿。
2. 将B-roll素材缩小至70%，底部铺设纯白背景层。
3. 为特定B-roll添加黑白滤镜以区分层级。
4. 提取文案中的强情绪词，使用大号粗体字体放置于屏幕正中央。
5. 为文字添加缩放弹出动画，对齐发音节点。

## Techniques

- **留白画中画布局 (White Border Layout)**：将原视频素材缩小至画面比例的60%-70%，放置在纯白背景上，形成类似相框的视觉效果。（见镜头 2, 5, 6, 7）
- **居中动态粗体排版 (Centered Kinetic Typography)**：提取口播核心词，使用极粗的字体（如Helvetica Black或特定衬线体），设置缩放或淡入动画，直接叠加在画面正中央。（见镜头 1, 2, 3, 5, 6, 7）
- **多重元视角混剪 (Meta-Perspective B-roll)**：穿插拍摄设备屏幕、软件界面、文件列表等幕后（BTS）素材，使用黑白滤镜与主画面区分。（见镜头 2, 5, 6, 7）

## Structure of the reference

- Format: 9:16, 14.4 s, 7 shots — 快节奏，高频切镜配合文字弹出，约29切/分钟
- Hook: 半暗调侧光下人物直视镜头，醒目的红白动态文字瞬间抓住视觉焦点。
- Beats: 痛点陈述 → 场景展示 → 递进强调 → 幕后花絮闪现

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 8.7–15.8 | MCU | static | open | 建立专业且严肃的基调，提出核心观点。 |
| 2 | 20.6–22.0 | WS | static | cut | 展示工作环境，提供视觉上下文。 |
| 3 | 22.0–24.4 | MCU | static | cut | 切换场景打破单调，继续口播输出。 |
| 4 | 24.4–25.2 | CU | static | cut | 作为视觉休止符和结构分隔。 |
| 5 | 25.2–26.4 | CU | static | cut | 展现工作量和过程细节。 |
| 6 | 26.4–27.1 | MS | static | cut | 增加真实感与幕后揭秘感。 |
| 7 | 27.1–28.0 | CU | static | cut | 强化“制作中”的元视角。 |

## Prompt templates

### typography_style

```text
Use bold, oversized {font_type} font in {text_color}, centered on screen. Animate with a quick pop-in effect synced to the word '{keyword}'.
```

### pip_layout

```text
Scale the video track '{b_roll_clip}' down to {scale_percent}%. Place a solid {background_color} matte underneath.
```

## QA checklist

- 文字是否足够大且位于视觉中心？
- 画中画的留白边框是否均匀？
- 文字弹出是否严格对齐语音节奏？

## Pitfalls

- 文字颜色与背景对比度不够导致看不清
- 文字停留时间过长拖慢节奏
- 画中画素材过于杂乱失去焦点

## Likely tools

Premiere Pro, After Effects, CapCut — 实拍口播与B-roll素材 -> 在剪辑软件中构建留白画中画序列 -> 使用AE或剪辑软件的字幕插件制作卡点动态文字 -> 调色与黑白处理 (confidence: high)

## Open questions

- 具体的字体名称
- 文字弹出时是否叠加了特定音效
- AI工具是否参与了字幕的自动生成与排版


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
