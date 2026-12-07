---
name: fisheye-subject-framing-overlay
description: "为视频添加鱼眼畸变、网格线和居中高亮文本，用于制作视频散文或强调构图技巧的视觉特效。"
---

# 鱼眼构图网格教学特效

通过局部鱼眼变形、网格线覆盖和中心文本叠加，直观展示主体居中的构图技巧。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要讲解摄影构图时
- 制作具有复古监视器或特殊镜头感的视频散文
- 强调画面中心主体

## Inputs

- 居中构图的视频素材
- 一句话教学文案
- 需高亮的关键词

## Workflow

1. 应用圆角矩形遮罩，将素材置于黑色背景中央
2. 添加鱼眼（桶形）畸变效果，使画面向外膨胀
3. 生成覆盖全图的网格，并使其随画面一起产生鱼眼弯曲
4. 在画面正中心添加粗体无衬线文字
5. 将文案中的关键词颜色设为亮黄色以形成对比

## Techniques

- **鱼眼畸变与网格遮罩**：1. 导入实拍素材并添加圆角矩形遮罩；2. 应用“球面化”或“光学补偿”特效制造中心膨胀感；3. 新建网格图层并绑定同等畸变参数；4. 整体置于黑背景上。（见镜头 2）
- **双色高亮字幕**：1. 在画面正中央添加文本层；2. 将想要强调的关键词（如centered）填充为高对比度的亮黄色；3. 添加轻微的淡入或缩放动画。（见镜头 2）

## Structure of the reference

- Format: 4:3, 4.3 s, 2 shots — 慢速
- Hook: 模糊背景中的发光数字引导视觉，迅速切入变形的鱼眼教学画面。
- Beats: 序号引导 → 鱼眼特效展示与文本强调

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 14.3–15.8 | ECU | static | open | 作为章节过渡，引导观众注意力至下一个知识点。 |
| 2 | 15.8–18.6 | MS | static | cut | 直观演示鱼眼镜头下主体居中的视觉效果及构图规则。 |

## Prompt templates

### fisheye-visual-description

```text
A video of {subject} in {setting}, framed inside a rounded square mask on a solid black background, featuring heavy fisheye barrel distortion. Overlaid with a thin, curved white grid that follows the distortion, and bold text reading '{text}' in the center, with the word '{highlight_word}' in yellow.
```

## QA checklist

- 画面是否呈现明显的中心膨胀鱼眼效果？
- 网格线是否与画面边缘的弧度保持一致？
- 主体是否严格处于画面和畸变的正中心？
- 文本是否居中且关键词颜色醒目？

## Pitfalls

- 畸变程度过高导致主体面部或关键信息无法辨认
- 网格线过粗或不透明度过高，喧宾夺主
- 原素材主体不居中，导致畸变后位置偏移

## Likely tools

After Effects, CapCut — 使用自有素材 -> 导入后期软件制作圆角遮罩 -> 添加鱼眼及网格特效 -> 叠加双色文本 -> 导出。 (confidence: high)

## Open questions

- 视频实际的背景音乐和旁白内容
- 片头模糊背景数字动画的具体实现步骤（预设或手动关键帧）


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
