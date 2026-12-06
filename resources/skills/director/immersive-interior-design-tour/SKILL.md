---
name: immersive-interior-design-tour
description: "Immersive Interior Design Tour / Immersive Interior Design Tour（题材形式）：Style keywords as compact tags (Wabi-sabi · diffused light · low-saturation warm); 4-6 frames emotional arc; camera-movement annotation rule; 0-2s hook 当用户提到室内设计、家居漫游、装修、空间漫游、侘寂、样板间、家装视频、房屋展示、interior design tour、room walkthrough、wabi-sabi、Nordic minimalism、light luxury、home tour、panoramic interior时使用。"
---

# Immersive Interior Design Tour · Immersive Interior Design Tour

维度：题材形式 · 价值：med · 适用输入：reference-image

## 做法

- Style keywords as compact tags (Wabi-sabi · diffused light · low-saturation warm); 4-6 frames emotional arc; camera-movement annotation rule; 0-2s hook
- 原流程阶段：requirements (space type, style keywords) → multimodal reference analysis → 4-6 frame storyboard with emotional arc → wide panoramic interior images → video → BGM → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：interior tour 15s 9:16；时长参考 15s fixed；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

室内设计 · 家居漫游 · 装修 · 空间漫游 · 侘寂 · 样板间 · 家装视频 · 房屋展示 · interior design tour · room walkthrough · wabi-sabi · Nordic minimalism · light luxury · home tour · panoramic interior

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
