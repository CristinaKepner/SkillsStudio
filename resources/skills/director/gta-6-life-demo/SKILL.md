---
name: gta-6-life-demo
description: "GTA 6 Life Demo / GTA 6 Life Demo（题材形式）：Recipe-based shots (one-take life slice / chase-fight / stunning high-frequency); 11 handheld mentions; only borrow visual grammar, no logos/UI/plates 当用户提到GTA、侠盗猎车、开放世界、游戏风格、第三人称游戏、真人转GTA、街头犯罪、UE渲染、GTA、open world、third-person game、UE render、game trailer、photo to game character、Vice City、crime vlog时使用。"
---

# GTA 6 Life Demo · GTA 6 Life Demo

维度：题材形式 · 价值：high · 适用输入：reference-image

## 做法

- Recipe-based shots (one-take life slice / chase-fight / stunning high-frequency); 11 handheld mentions; only borrow visual grammar, no logos/UI/plates
- 原流程阶段：spec + legal guardrails → key elements from user photo → single-shot one-take recipe → multi-cut event recipe → high-frequency shot recipe → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：game-trailer style clip 30-60s；时长参考 5-12s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、no-music+no-subtitles、no-subtitles。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

GTA · 侠盗猎车 · 开放世界 · 游戏风格 · 第三人称游戏 · 真人转GTA · 街头犯罪 · UE渲染 · GTA · open world · third-person game · UE render · game trailer · photo to game character · Vice City · crime vlog

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
