---
name: single-image-to-film-top-tier-executive-director-skill
description: "单图成片（视觉基因拆解） / Single image to film（流程骨架）：先做视觉基因拆解：光源类型与主光方向、主/次/点缀色 6:3:1、材质与几何张力、物体遮挡与可动方向；结果只用来指导分镜和视频提示词，不用于生成新图。 当用户提到一张图、单图、这张图、图生视频、拿这张、图片动起来、让它动、single image、from this image、image to film、image to video、animate this image时使用。"
---

# 单图成片（视觉基因拆解） · Single image to film

维度：流程骨架 · 价值：high · 适用输入：reference-image

## 做法

- 先做视觉基因拆解：光源类型与主光方向、主/次/点缀色 6:3:1、材质与几何张力、物体遮挡与可动方向；结果只用来指导分镜和视频提示词，不用于生成新图。
- 给导演 3 个一句话方向（如 CG 动画 / TVC / 趣味动画）让他选，再写规格。
- 分镜表按 15 秒一张，每张 7–12 镜，每 3 秒一个视觉焦点、每 7 秒一个高潮运动；长镜放表的中间；必须先给导演确认再登记。
- 只锁原图为唯一参考，禁止生成中间图或新元素；禁止黑场、白场、叠化、淡入淡出。
- 视频按镜序直接生成，分镜表登记后不得改动内容；时间线不单独生成音频。

## 节点配方

```text
image(参照) → text(视觉基因) → table(分镜表) → camera → video-generate(i2v 原图唯一参考)
```

## 触发词

一张图 · 单图 · 这张图 · 图生视频 · 拿这张 · 图片动起来 · 让它动 · single image · from this image · image to film · image to video · animate this image

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；作者 @渊静。由 SkillsLab 导出，规则经过整理。
