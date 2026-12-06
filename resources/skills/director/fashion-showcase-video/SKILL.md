---
name: fashion-showcase-video
description: "Fashion Showcase Video / Fashion Showcase Video（题材形式）：Fabric dynamic physics (silk float vs wool stiff) drives camera movement; runway = dramatic light/minimal background/restrained gait; 6-grid preview 当用户提到服装展示、时装秀、穿搭、走秀、服装视频、T台、街拍、衣服展示、fashion showcase、runway、lookbook、clothing video、street style、fabric motion、outfit、model walk时使用。"
---

# Fashion Showcase Video · Fashion Showcase Video

维度：题材形式 · 价值：high · 适用输入：product-asset

## 做法

- Fabric dynamic physics (silk float vs wool stiff) drives camera movement; runway = dramatic light/minimal background/restrained gait; 6-grid preview
- 原流程阶段：lock shooting style (runway vs lifestyle) → clothing analysis (fabric, color, drape physics) → clothing/character design → scene candidates + empty scene images → asset binding + 6-grid storyboard preview → video …
- 成片形态：fashion video 15s 9:16；时长参考 15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：chiaroscuro/negative-fill、no-music+no-subtitles、no-subtitles。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

服装展示 · 时装秀 · 穿搭 · 走秀 · 服装视频 · T台 · 街拍 · 衣服展示 · fashion showcase · runway · lookbook · clothing video · street style · fabric motion · outfit · model walk

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
