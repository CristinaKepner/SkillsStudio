---
name: j-pop-idol-mv
description: "J-Pop Idol MV / J-Pop Idol MV（题材形式）：Five member archetypes (center, genki, shy, cool, emotional), scene templates, Heisei highlight bloom/flare retained; vertical needs Wan2.6/Kling since Seedance lacks native vertical 当用户提到偶像MV、日系偶像、平成、青春MV、女团、J-Pop、夏日青春、学园、J-Pop idol、idol MV、Heisei、youth film、girl group、after school、summer youth、center girl时使用。"
---

# J-Pop Idol MV · J-Pop Idol MV

维度：题材形式 · 价值：high · 适用输入：audio

## 做法

- Five member archetypes (center, genki, shy, cool, emotional), scene templates, Heisei highlight bloom/flare retained; vertical needs Wan2.6/Kling since Seedance lacks native vertical
- 原流程阶段：spec (Heisei film idol, summery youth color) → storyboard (daily life -> after school -> friendship -> practice -> stage -> sunset) → member archetype key elements → scene templates → voices → vertical (9:16) mode…
- 成片形态：idol MV 30s-3min；时长参考 5-30s shots; 9:16 vertical rules；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：natural-language-prompt-formula、no-music+no-subtitles、no-subtitles、shot-continuity、three-view+4grid-scene。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

偶像MV · 日系偶像 · 平成 · 青春MV · 女团 · J-Pop · 夏日青春 · 学园 · J-Pop idol · idol MV · Heisei · youth film · girl group · after school · summer youth · center girl

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
