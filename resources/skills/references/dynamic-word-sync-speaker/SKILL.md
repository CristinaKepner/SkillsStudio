---
name: dynamic-word-sync-speaker
description: "生成暗光环境下的压迫感口播视频，侧边叠加与语音精确同步的逐字弹出字幕，适用于知识付费或强观点表达。"
---

# 暗光动态逐字字幕口播

在暗光环境中通过固定机位直视镜头的口播，配合压迫感极强的逐字弹出字幕，营造高度专注与说服力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要传达震撼人心的金句
- 制作极简风格的知识分享视频
- 建立坚定有力的IP人设

## Inputs

- 口播文案
- 人物外观描述或原视频

## Workflow

1. 生成或拍摄极简暗调环境下的中近景人物口播视频。
2. 生成坚定有力的配音并进行精准口型对齐。
3. 识别音频生成字幕，将文本块置于人物旁边空白处。
4. 为字幕添加逐字显示特效，对文案中的核心词句进行放大处理。

## Techniques

- **逐字动效字幕 (Word-by-word Text Sync)**：在剪辑软件中识别语音，设置字幕动画为“逐字弹出”或“卡拉OK”效果，手动将核心重音词放大并改为全大写。（见镜头 1）
- **极简暗场布光**：关闭所有环境灯，仅保留一盏极弱的面光（或使用显示器补光），制造强烈的视觉压迫与沉浸感。（见镜头 1）

## Structure of the reference

- Format: 9:16, 14.2 s, 1 shots — 一镜到底，极简0剪辑
- Hook: 暗光下人物直视镜头并伴随手势，旁边文字按说话节奏瞬间逐字弹出。
- Beats: 金句吸睛 → 强化观点 → 坚定收尾 → 骤然黑屏

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–14.2 | MCU | static | open | 消除背景干扰，将观众注意力强制聚焦于人物面部情绪与弹出的文字。 |

## Prompt templates

### dark-speaker-generation

```text
Medium close-up of {subject_description}, speaking intensely directly to the camera, low-key lighting, pitch dark background, assertive hand gestures, highly realistic.
```

## QA checklist

- 背景是否足够暗以突出主体？
- 字幕是否严格按照发音逐字出现？
- 核心关键词是否在视觉上被放大或大写强调？

## Pitfalls

- 环境光过亮导致画面失去压迫感。
- 字幕弹出速度与语速脱节。
- 人物缺乏肢体语言，显得呆板。

## Likely tools

剪映 / CapCut (字幕动效), HeyGen / SadTalker (若为AI数字人对口型) — 原生拍摄/生成数字人 -> 导入剪辑软件提取音频 -> 生成字幕并应用逐字动效 -> 手动调整重音词排版 -> 导出 (confidence: high)

## Open questions

- 视频主体是真人实拍还是AI生成的数字人。
- 音频是否经过AI克隆或后期降噪处理。
- 具体的字幕制作工具（大概率为剪映，但不排除AE模板）。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
