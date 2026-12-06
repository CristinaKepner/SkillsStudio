---
name: million-dollar-cinematic-long-take
description: "Million-dollar Cinematic Long Take / Million-dollar Cinematic Long Take（工种方法）：Design shootability before prompting: characters -> space -> camera path (order not reversible); character placement must clear camera path; pacing presets (slow pan / mid traverse / close-follow) 当用户提到电影长镜头、一镜到底、运镜设计、分镜预演、长镜头、跟拍、镜头调度、贵价大片、long take、oner、camera movement design、previsualization、tracking shot、shot list director、shootability时使用。"
---

# Million-dollar Cinematic Long Take · Million-dollar Cinematic Long Take

维度：工种方法 · 价值：med · 适用输入：any

## 做法

- Design shootability before prompting: characters -> space -> camera path (order not reversible); character placement must clear camera path; pacing presets (slow pan / mid traverse / close-follow)
- 原流程阶段：role definition (shot list director + previs + camera designer) → parameters (characters, pacing) → spec → characters then space then camera movement → video generation → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：single long take 16:9；时长参考 not specified；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：handheld-micro-shake+film-grain、no-music+no-subtitles、no-subtitles。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

电影长镜头 · 一镜到底 · 运镜设计 · 分镜预演 · 长镜头 · 跟拍 · 镜头调度 · 贵价大片 · long take · oner · camera movement design · previsualization · tracking shot · shot list director · shootability

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
