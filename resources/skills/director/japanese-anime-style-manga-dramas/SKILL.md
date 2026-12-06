---
name: japanese-anime-style-manga-dramas
description: "Japanese Anime-Style Manga Dramas / Japanese Anime-Style Manga Dramas（题材形式）：Principles: multi-camera narrative, physical lighting, restrained performance, continuity; asset tagging by role (start_frame/end_frame/reference_*); same-model image variation 当用户提到日漫风、漫剧、日系动画、漫改短剧、分镜动画、多机位、动画短片、Japanese anime、manga drama、multi-camera narrative、physical lighting、restrained performance、2K identity sheet、anime short时使用。"
---

# Japanese Anime-Style Manga Dramas · Japanese Anime-Style Manga Dramas

维度：题材形式 · 价值：med · 适用输入：script

## 做法

- Principles: multi-camera narrative, physical lighting, restrained performance, continuity; asset tagging by role (start_frame/end_frame/reference_*); same-model image variation
- 原流程阶段：parse inspiration/script (mark auto-expanded) → spec → asset tagging (start/end frame, ref image/video/audio) → storyboard → identity sheets 16:9 2K → shots → voices → super resolution → assembly；每个阶段停下让导演确认，已有素材先…
- 成片形态：anime short 10s-10min；时长参考 7-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、lip-sync/dialogue-attribution、no-music+no-subtitles、no-subtitles、shot-continuity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

日漫风 · 漫剧 · 日系动画 · 漫改短剧 · 分镜动画 · 多机位 · 动画短片 · Japanese anime · manga drama · multi-camera narrative · physical lighting · restrained performance · 2K identity sheet · anime short

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
