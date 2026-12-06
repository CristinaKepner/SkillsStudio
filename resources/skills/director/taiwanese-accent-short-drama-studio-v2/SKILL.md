---
name: taiwanese-accent-short-drama-studio-v2
description: "Taiwanese Accent Short Drama Studio_v2 / Taiwanese Accent Short Drama Studio_v2（题材形式）：Dialogue every 3-5 seconds, handheld breathing, background crowds with at least 3 behaviors per scene, sample-then-full with auto-retry once on camera rule failure 当用户提到台湾腔、台剧、方言短剧、台湾口音、日常短剧、街头生活、口型同步、配音、Taiwanese accent、Taiwan drama、dialect short drama、lip-sync、handheld realism、crowd behavior、dubbing时使用。"
---

# Taiwanese Accent Short Drama Studio_v2 · Taiwanese Accent Short Drama Studio_v2

维度：题材形式 · 价值：high · 适用输入：idea

## 做法

- Dialogue every 3-5 seconds, handheld breathing, background crowds with at least 3 behaviors per scene, sample-then-full with auto-retry once on camera rule failure
- 原流程阶段：input analysis and story lock (dialogue every 3-5s) → character design → scene design (crowd >=3 behaviors) → shot list → sample generation (1-2 key emotional shots) → full generation and QC (lip-sync error <=0.05…
- 成片形态：dialect short drama；时长参考 3-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：lip-sync/dialogue-attribution、no-subtitles、sample-then-full、shot-continuity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

台湾腔 · 台剧 · 方言短剧 · 台湾口音 · 日常短剧 · 街头生活 · 口型同步 · 配音 · Taiwanese accent · Taiwan drama · dialect short drama · lip-sync · handheld realism · crowd behavior · dubbing

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
