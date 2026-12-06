---
name: takarazuka-revue-stage-performance-aesthetics
description: "Takarazuka Revue Stage Performance Aesthetics / Takarazuka Revue Stage Performance Aesthetics（视觉风格）：3D matrix (6 troupes x 6 emotional styles x 4 stage formats) locks palette/costume/makeup/cinematography/music; Takarazuka-specific shot codes 当用户提到宝冢、宝塚、歌剧、华丽舞台、男役、日本歌舞团、舞台美学、闪耀、Takarazuka、revue、stage performance、otokoyaku、grand staircase、musical theatre Japan、2.39:1 stage时使用。"
---

# Takarazuka Revue Stage Performance Aesthetics · Takarazuka Revue Stage Performance Aesthetics

维度：视觉风格 · 价值：high · 适用输入：idea

## 做法

- 3D matrix (6 troupes x 6 emotional styles x 4 stage formats) locks palette/costume/makeup/cinematography/music; Takarazuka-specific shot codes
- 原流程阶段：3D matrix (troupe x emotion x stage format) → spec (2.39:1, Japanese) → storyboard with Takarazuka lens codes → elements → voices → video → songs → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：stage revue 12-15s shots；时长参考 10-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、no-music+no-subtitles、no-subtitles、shot-continuity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

宝冢 · 宝塚 · 歌剧 · 华丽舞台 · 男役 · 日本歌舞团 · 舞台美学 · 闪耀 · Takarazuka · revue · stage performance · otokoyaku · grand staircase · musical theatre Japan · 2.39:1 stage

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
