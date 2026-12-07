---
name: floating-ui-workflow-explainer
description: "构建带有3D悬浮感的科技风UI面板动画，通过模拟真实软件交互（如打字输入、进度加载）来直观讲解AI工具的使用原理和前后对比。"
---

# 悬浮UI动效工作流展示

通过带有科技感的悬浮UI动效和打字机效果，直观且平滑地演示AI生图的前后对比与操作过程。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 科普AI工具操作步骤
- 展示提示词对画面的具体影响
- 需要将枯燥的图文教程视频化包装时

## Inputs

- 原图素材
- 结果图素材
- 核心提示词文本
- 解说音频

## Workflow

1. 搭建深色带微粒的质感背景。
2. 导入预设好的UI面板分层素材。
3. 对齐音频，制作提示词框的打字机动画。
4. 打字完成后，在UI图片区使用淡入或扫光特效切换至结果图。
5. 为整体面板添加轻微的缩放或位置漂移，增加动态感。

## Techniques

- **拟物UI工作流包装**：1. 在Figma等软件设计深色模式的AI工具UI外壳。2. 将前后两张图片素材嵌入UI的图片展示区。3. 在AE中将UI图层开启3D，添加缓慢的位移模拟悬浮。4. 对提示词文本使用‘打字机’预设，同时用透明度关键帧实现旧图到新图的淡入淡出。（见镜头 1）

## Structure of the reference

- Format: 9:16, 5 s, 1 shots — 极缓
- Hook: 深邃背景中浮现出带有霓虹绿高光的生成器UI面板，瞬间确立科技教程基调。
- Beats: 原图UI展示 → 模拟打字输入新提示词 → 无缝淡入新图结果

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 33.2–38.2 | CU | static | open | 将抽象的AI生图过程具象化为易懂的UI交互动画。 |

## Prompt templates

### 科技感背景素材

```text
Dark ethereal background space with floating glowing dust particles, deep depth of field, 8k resolution.
```

## QA checklist

- UI界面文字是否在手机端清晰可读
- 打字动画的节奏是否与解说语速匹配
- 整体配色是否保持深色与单一高亮色的对比

## Pitfalls

- UI面板包含过多无用按钮导致视觉失焦
- 动画速度过快，观众来不及阅读提示词内容

## Likely tools

Figma, After Effects, CapCut — 先生成所需的源图片和目标图片 -> 在设计软件中绘制UI界面拆分图层 -> 导入动效软件制作悬浮、打字和图片切换动画 -> 剪辑软件添加配音与高亮字幕。 (confidence: high)

## Open questions

- UI界面的确切制作软件（网页原型录屏还是纯后期合成）
- 是否使用了特定的插件生成背景粒子


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
