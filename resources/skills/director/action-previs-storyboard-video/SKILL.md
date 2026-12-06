---
name: action-previs-storyboard-video
description: "Action Previs Storyboard Video / Action Previs Storyboard Video（流程骨架）：Two entry modes (concept vs existing previs frames), PREVIS storyboard frame first then video; model rules for action continuity; 22 Seedance mentions 当用户提到动作预演、分镜预演、previs、打戏、动作戏、武打分镜、预览、动作设计、action previs、previsualization、fight choreography、storyboard to video、action sequence、stunt、three-view时使用。"
---

# Action Previs Storyboard Video · Action Previs Storyboard Video

维度：流程骨架 · 价值：high · 适用输入：any

## 做法

- Two entry modes (concept vs existing previs frames), PREVIS storyboard frame first then video; model rules for action continuity; 22 Seedance mentions
- 原流程阶段：mode determination (concept->storyboard / storyboard->video) → character three-view registration → spec → previs storyboard images → video generation per shot → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：previs / action sequence 10-15s shots；时长参考 6-15s per shot；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、no-subtitles、shot-continuity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

动作预演 · 分镜预演 · previs · 打戏 · 动作戏 · 武打分镜 · 预览 · 动作设计 · action previs · previsualization · fight choreography · storyboard to video · action sequence · stunt · three-view

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
