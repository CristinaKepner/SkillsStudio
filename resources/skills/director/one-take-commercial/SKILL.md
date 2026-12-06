---
name: one-take-commercial
description: "One-Take Commercial / One-Take Commercial（题材形式）：From shot 2 onward, each prompt starts with a continuation description: character position, gaze, gesture, lighting, shot size/angle inherited from previous end 当用户提到一镜到底广告、长镜头广告、连续镜头、产品广告、无缝转场广告、一镜到底、one-take commercial、continuous shot ad、seamless continuation、chained shots、product flythrough时使用。"
---

# One-Take Commercial · One-Take Commercial

维度：题材形式 · 价值：med · 适用输入：product-asset

## 做法

- From shot 2 onward, each prompt starts with a continuation description: character position, gaze, gesture, lighting, shot size/angle inherited from previous end
- 原流程阶段：spec → storyboard → asset binding → elements → start frame per chunk → final_shot with continuation description → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：one-take ad 30-45s (15s chunks)；时长参考 10-15s chunks, up to 3 min；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：sample-then-full、shot-continuity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

一镜到底广告 · 长镜头广告 · 连续镜头 · 产品广告 · 无缝转场广告 · 一镜到底 · one-take commercial · continuous shot ad · seamless continuation · chained shots · product flythrough

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
