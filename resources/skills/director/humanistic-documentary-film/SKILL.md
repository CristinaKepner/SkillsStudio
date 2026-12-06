---
name: humanistic-documentary-film
description: "Humanistic Documentary Film / Humanistic Documentary Film（题材形式）：Natural light only (morning/dusk/overcast/window), 16:9 or 2.35:1, restrained handheld 当用户提到人文纪录片、纪实、人物纪录片、生活纪录、自然光、长镜头纪实、旁白纪录片、humanistic documentary、observational、natural light、2.35:1 anamorphic、narration、slice of life documentary时使用。"
---

# Humanistic Documentary Film · Humanistic Documentary Film

维度：题材形式 · 价值：med · 适用输入：idea

## 做法

- Natural light only (morning/dusk/overcast/window), 16:9 or 2.35:1, restrained handheld
- 原流程阶段：spec → storyboard → asset binding → element images → start frames → shots → narration + BGM → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：documentary 5-12s shots；时长参考 6-12s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

人文纪录片 · 纪实 · 人物纪录片 · 生活纪录 · 自然光 · 长镜头纪实 · 旁白纪录片 · humanistic documentary · observational · natural light · 2.35:1 anamorphic · narration · slice of life documentary

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
