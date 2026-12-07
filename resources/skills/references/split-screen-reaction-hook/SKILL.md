---
name: split-screen-reaction-hook
description: "创建高转化率的三分屏教学钩子。适用于展示惊艳的AI转换效果，通过强情绪引导抓住注意力。"
---

# 爆款AI实操教程钩子与包装

通过上下分屏的夸张反应对比效果，并以高质感的3D动效UI引出教程，迅速抓人眼球。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我要做教程视频开头
- 如何展示生成的炫酷视频
- 设计爆款拆解的钩子

## Inputs

- 核心展示视频
- 真人反应素材
- 钩子文案

## Workflow

1. 将项目设置为9:16比例。
2. 屏幕顶端30%放面部，中间40%放核心视频，底部30%放手部。
3. 确保中间视频惊艳转换瞬间，顶部人物表情同步剧烈变化。
4. 在画面中央偏上添加粗体、高对比度的提问式标题。

## Techniques

- **三分屏反应式钩子**：1. 画面垂直分三份。2. 顶部放夸张反应人脸。3. 中间放最精彩的特效片段。4. 底部放手部或辅助画面。5. 中心叠加痛点文字。（见镜头 1）
- **高级感3D空间UI包装**：1. 在AE中建深色背景。2. 导入UI开启3D图层并设景深。3. 用发光特效点缀关键元素。4. 将作品以画中画排列在Z轴运动。（见镜头 2）

## Structure of the reference

- Format: 9:16, 21 s, 2 shots — 慢速剪辑，依赖画面内动效
- Hook: 开篇三段式分屏，中间展示暗黑到明亮的惊艳视频转换，配以大字直击痛点。
- Beats: 效果展示与反应 → 品牌与高光混剪 → 切入实操界面

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–9.1 | MCU | static | open | 强烈的视觉对比和真人反应作为钩子，激发观众好奇心。 |
| 2 | 9.1–21.0 | MS | push in | cut | 提升视频质感，展示过往成果建立专业度，平滑过渡到教学步骤。 |

## Prompt templates

### hook-text

```text
为展示 {topic} 的视频生成简短有力的英文钩子标题，不超过4个词，如 'HOW TO DO THIS'。
```

## QA checklist

- 画面是否填满无黑边？
- 中间视频是否是视觉最高光？
- 人物反应是否与视频变化对齐？
- 文字是否清晰且未遮挡关键内容？

## Pitfalls

- 反应过于平淡，无法带动情绪。
- 核心视频铺垫太长，观众提前划走。
- 画面元素过多显得杂乱。

## Likely tools

Higgsfield (视频生成), After Effects (动效包装), CapCut (剪辑) — AI生成核心视频 -> 实拍人物反应 -> AE制作3D UI动画 -> 剪辑软件多轨排版与加字。 (confidence: high)

## Open questions

- 具体的AI生成工具组合
- BGM和音效细节
- UI动画是否使用了特定插件模板


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
