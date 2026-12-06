---
name: immersive-handheld-tracking-shot
description: "Immersive Handheld Tracking Shot / Immersive Handheld Tracking Shot（特效模板）：Mandatory handheld/FPV dynamic, real-scene lighting, dialogue camera diversification, emotional-dialogue realism, locked dialogue attribution, cross-shot continuity; crowd prompts rules 当用户提到手持跟拍、沉浸式、FPV跟拍、过肩跟拍、一镜到底、现实主义对话、手持镜头、handheld tracking、FPV over-the-shoulder、immersive、one-shot mode、dialogue scene camera、realistic cinematic、lip-sync时使用。"
---

# Immersive Handheld Tracking Shot · Immersive Handheld Tracking Shot

维度：特效模板 · 价值：high · 适用输入：script

## 做法

- Mandatory handheld/FPV dynamic, real-scene lighting, dialogue camera diversification, emotional-dialogue realism, locked dialogue attribution, cross-shot continuity; crowd prompts rules
- 原流程阶段：spec (fpv_mode, one_shot_mode, subtitles off, BGM off) → script emotion -> physical action + camera → storyboard confirm → character identity board → scene+character fusion prompts → shot videos (MultiModalToVideo…
- 成片形态：realistic cinematic dialogue scenes up to 5+ min；时长参考 5-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、handheld-micro-shake+film-grain、lip-sync/dialogue-attribution、no-music+no-subtitles、no-subtitles、shot-continuity。

## 节点配方

```text
image(参照) → camera → video-generate(i2v)
```

## 触发词

手持跟拍 · 沉浸式 · FPV跟拍 · 过肩跟拍 · 一镜到底 · 现实主义对话 · 手持镜头 · handheld tracking · FPV over-the-shoulder · immersive · one-shot mode · dialogue scene camera · realistic cinematic · lip-sync

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
