---
name: kurosawa-style-short-film
description: "Kurosawa-Style Short Film / Kurosawa-Style Short Film（导演方法）：Modular prompt assembly: ENV/character-color/PHYSICS_BLOCK R1-R16/composition codes C-01..C-18/shot-scale table/unified negative prompt, plus timed video slots [00.0s-Xs]; scene color archive by narrative phase (order =… 当用户提到黑泽明、七武士、乱、影武者、战国、武士、颜色符号、日本时代剧、Kurosawa、Seven Samurai、Ran、samurai、jidaigeki、scene color archive、telephoto battlefield、wind and rain时使用。"
---

# Kurosawa-Style Short Film · Kurosawa-Style Short Film

维度：导演方法 · 价值：high · 适用输入：idea

## 做法

- Modular prompt assembly: ENV/character-color/PHYSICS_BLOCK R1-R16/composition codes C-01..C-18/shot-scale table/unified negative prompt, plus timed video slots [00.0s-Xs]; scene color archive by narrative phase (order =…
- 原流程阶段：collect info → narrative spec → character+scene color design + keyframes → shot list → batch shot drawing per chapter with confirm → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：samurai/period short 1-4+ min；时长参考 1-4 min, batch by chapter；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-subtitles、shot-continuity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

黑泽明 · 七武士 · 乱 · 影武者 · 战国 · 武士 · 颜色符号 · 日本时代剧 · Kurosawa · Seven Samurai · Ran · samurai · jidaigeki · scene color archive · telephoto battlefield · wind and rain

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
