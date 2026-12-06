---
name: bullet-time-short-film
description: "Bullet Time Short Film / Bullet Time Short Film（视觉风格）：Bullet-time shot design with multi-angle scene grids (4-up reference) and character three-views; model lock 当用户提到子弹时间、时间冻结、环绕镜头、黑客帝国、慢动作、时间静止、360环绕、bullet time、time freeze、matrix effect、orbit shot、slow motion、360 rotation、frozen moment时使用。"
---

# Bullet Time Short Film · Bullet Time Short Film

维度：视觉风格 · 价值：med · 适用输入：any

## 做法

- Bullet-time shot design with multi-angle scene grids (4-up reference) and character three-views; model lock
- 原流程阶段：director guidance (2-3 story directions) → script → shot list → spec (GPT Image 2 + Seedance 2.0 locked) → three-view + 4-grid scene refs → video → super resolution → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：bullet-time short 15-60s；时长参考 4-15s per shot；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、asset-aspect-isolation、model-lock、natural-language-prompt-formula、no-music+no-subtitles、no-subtitles、sample-then-full、shot-continuity、three-view+4grid-scene。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

子弹时间 · 时间冻结 · 环绕镜头 · 黑客帝国 · 慢动作 · 时间静止 · 360环绕 · bullet time · time freeze · matrix effect · orbit shot · slow motion · 360 rotation · frozen moment

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
