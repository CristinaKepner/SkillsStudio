---
name: floating-priority-layers
description: "在人物讲解视频中添加三段式悬浮图文，配合手势展示信息优先级。适用于知识分享、分类盘点等场景。"
---

# 悬浮分层信息展示

通过手势配合悬浮的三段式图文，直观且具有互动感地展示信息的优先级。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 展示优先级
- 分类盘点
- 对比不同重要性的事物

## Inputs

- 带手势配合的人物讲解视频
- 三个层级的分类标题
- 各层级对应的图片素材和说明文字

## Workflow

1. 分析视频中人物手势的高度和时间点。
2. 将画面垂直划分为上、中、下三个区域。
3. 在各区域添加对应的层级标题（添加黑色描边保证辨识度）。
4. 将配图作为画中画插入标题下方，并添加辅助说明文字。
5. 同步图文元素的时间轴与手势动作。

## Techniques

- **三段式视觉分区**：将竖屏画面垂直均分为上中下三部分，分别添加代表高、中、低优先级的标题，并在下方插入对应配图。（见镜头 1, 2）
- **手势与图文互动**：录制时预留手势空间，后期在对应高度添加图文层，使手势动作（如平移框选）与图文位置相吻合。（见镜头 1, 2）

## Structure of the reference

- Format: 9:16, 7.77 s, 2 shots — 舒缓，约9.5剪辑/分钟
- Hook: 前3秒利用手势动作与悬浮图文的配合，迅速建立优先级层级视觉框架。
- Beats: 引出主题框架 → 分层展示具体内容

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.8 | MS | static | open | 建立三段式视觉结构，展示第一组分层信息。 |
| 2 | 3.8–7.8 | MS | static | cut | 展示第二组分层信息，保持视觉框架不变。 |

## Prompt templates

### raw_footage

```text
A person standing in the center of a 9:16 frame, talking to the camera, making horizontal hand gestures at head level, chest level, and waist level to indicate {topic}.
```

## QA checklist

- 图文是否明显分为三层结构？
- 文字是否清晰易读且不被背景干扰？
- 图文位置是否与人物手势高度匹配？
- 画面是否显得过于拥挤？

## Pitfalls

- 人物手势动作过大遮挡文字内容
- 单层配图过多导致画面杂乱
- 背景过于凌乱影响图文阅读

## Likely tools

手机相机, CapCut / 剪映 — 手机固定拍摄人物讲解及手势 -> 导入剪辑软件 -> 添加文本层 -> 使用画中画添加图片 -> 调整图文位置排版。 (confidence: high)

## Open questions

- 具体的音频内容和背景配乐风格
- 图片素材是否使用了特定的一键排版模板


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
