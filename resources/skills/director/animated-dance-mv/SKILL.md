---
name: animated-dance-mv
description: "Animated Dance MV / Animated Dance MV（题材形式）：Beat-based 15s choreography tables, uploaded music is sole beat track (never replace), full-body reference first, 3s hook/7s climax pacing 当用户提到动漫舞蹈、舞蹈MV、二次元舞蹈、虚拟偶像、动画MV、跳舞、舞蹈视频、编舞、animated dance、dance MV、anime dance、choreography、beat sync、idol dance、vertical dance video时使用。"
---

# Animated Dance MV · Animated Dance MV

维度：题材形式 · 价值：high · 适用输入：reference-image

## 做法

- Beat-based 15s choreography tables, uploaded music is sole beat track (never replace), full-body reference first, 3s hook/7s climax pacing
- 原流程阶段：prerequisites (main character image required) → music strategy (upload or lyrics_to_song) → MV creative direction → choreography outline → official shot list (15s tables) → full-body reference → segment generation…
- 成片形态：dance MV 9:16, 15s segments；时长参考 15s segments, 30s+；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：15s-table-head-to-tail、3s-hook/7s-climax、anchor-frame、no-subtitles、shot-continuity、user-plot-fidelity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

动漫舞蹈 · 舞蹈MV · 二次元舞蹈 · 虚拟偶像 · 动画MV · 跳舞 · 舞蹈视频 · 编舞 · animated dance · dance MV · anime dance · choreography · beat sync · idol dance · vertical dance video

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
