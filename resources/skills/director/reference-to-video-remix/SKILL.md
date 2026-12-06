---
name: reference-to-video-remix
description: "Reference to video-remix / Reference to video-remix（流程骨架）：Preserve reference cut points, shot type, camera movement, framing and rhythm; only swap who/what; natural-language shot descriptions with cut markers (Shot1 0-4s ...) 当用户提到视频翻拍、复刻视频、同款、参考视频改编、镜头复刻、爆款复刻、换主角、video remix、recreate reference video、same shots new subject、remake、shot breakdown、swap subject时使用。"
---

# Reference to video-remix · Reference to video-remix

维度：流程骨架 · 价值：med · 适用输入：reference-video

## 做法

- Preserve reference cut points, shot type, camera movement, framing and rhythm; only swap who/what; natural-language shot descriptions with cut markers (Shot1 0-4s ...)
- 原流程阶段：analyze reference video in detail + key reference frames → spec → storyboard (one-to-one with shot breakdown) → elements + voice reference → shots referencing element images → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不…
- 成片形态：remix of uploaded video；时长参考 reference length；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、handheld-micro-shake+film-grain、no-music+no-subtitles、no-subtitles、timed-cut-markers。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

视频翻拍 · 复刻视频 · 同款 · 参考视频改编 · 镜头复刻 · 爆款复刻 · 换主角 · video remix · recreate reference video · same shots new subject · remake · shot breakdown · swap subject

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
