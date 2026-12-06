---
name: ensemble-intro-animation
description: "Ensemble Intro Animation / Ensemble Intro Animation（特效模板）：Continuous Chinese paragraph prompts with no segment tags or timestamps; one group image -> one video 当用户提到群像介绍、角色介绍动画、合照动起来、多人介绍、人物登场、群像、ensemble intro、group photo to video、character introductions、cast reveal、group image animation时使用。"
---

# Ensemble Intro Animation · Ensemble Intro Animation

维度：特效模板 · 价值：med · 适用输入：reference-image

## 做法

- Continuous Chinese paragraph prompts with no segment tags or timestamps; one group image -> one video
- 原流程阶段：image analysis (character recognition report) → parameter confirmation → per-character shots → prompt synthesis → video generation；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：ensemble intro per group image；时长参考 4s per character；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：3s-hook/7s-climax、anchor-frame、ip-likeness-avoidance。

## 节点配方

```text
image(参照) → camera → video-generate(i2v)
```

## 触发词

群像介绍 · 角色介绍动画 · 合照动起来 · 多人介绍 · 人物登场 · 群像 · ensemble intro · group photo to video · character introductions · cast reveal · group image animation

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
