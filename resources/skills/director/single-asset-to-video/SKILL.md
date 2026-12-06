---
name: single-asset-to-video
description: "Single asset to video / Single asset to video（流程骨架）：Inventory every standalone asset as source of truth before writing spec/storyboard; timed internal cut markers (0-4s / 4-8s) 当用户提到素材成片、已有素材合成、单素材、把图/音频做成片、素材盘点、B-roll成片、single asset to video、asset inventory、B-roll、build film from assets、continue from generated assets、stitch assets时使用。"
---

# Single asset to video · Single asset to video

维度：流程骨架 · 价值：low · 适用输入：any

## 做法

- Inventory every standalone asset as source of truth before writing spec/storyboard; timed internal cut markers (0-4s / 4-8s)
- 原流程阶段：generate image/video/audio per request → inventory of outputs (source of truth) → analysis → spec → storyboard → shots with timed cut markers → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：film built from existing assets；时长参考 10-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：timed-cut-markers。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

素材成片 · 已有素材合成 · 单素材 · 把图/音频做成片 · 素材盘点 · B-roll成片 · single asset to video · asset inventory · B-roll · build film from assets · continue from generated assets · stitch assets

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
