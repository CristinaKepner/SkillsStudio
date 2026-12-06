---
name: classic-anime-op-ed-maker
description: "Classic Anime OP/ED Maker / Classic Anime OP/ED Maker（题材形式）：Phase-timed OP structure (high-energy montage 3-18s), orbiting-camera suitability checks for references, handheld micro-shake, 5s/3s pacing, climax rules 当用户提到动漫OP、动漫ED、片头曲、片尾、主题曲MV、90秒OP、番剧OP、动画片头、anime OP、anime ED、opening、ending credits、title sequence、theme song、TV anime intro时使用。"
---

# Classic Anime OP/ED Maker · Classic Anime OP/ED Maker

维度：题材形式 · 价值：high · 适用输入：any

## 做法

- Phase-timed OP structure (high-energy montage 3-18s), orbiting-camera suitability checks for references, handheld micro-shake, 5s/3s pacing, climax rules
- 原流程阶段：parameters (OP/ED, 90s, narrative mode) → spec → storyboard + audio layers → bind references → ED credits confirmation → shots with 3-18s fast-cut montage phases → SFX/credit subtitles → assembly；每个阶段停下让导演确认，已有素材先…
- 成片形态：anime OP/ED 90s；时长参考 90s (5s shots)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：handheld-micro-shake+film-grain、ip-likeness-avoidance、no-music+no-subtitles、no-subtitles、sample-then-full、shot-continuity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

动漫OP · 动漫ED · 片头曲 · 片尾 · 主题曲MV · 90秒OP · 番剧OP · 动画片头 · anime OP · anime ED · opening · ending credits · title sequence · theme song · TV anime intro

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
