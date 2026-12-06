---
name: image-to-beat-motion-video
description: "Image-to-Beat Motion Video / Image-to-Beat Motion Video（特效模板）：BPM-banded prompt examples (>120 EDM, 80-120 pop, <80 lo-fi, 93BPM dark trap); subject-type labeling (ANIMAL ground-level tracking, VEHICLE low look-up); dull-light detection; handheld micro-shake 当用户提到卡点视频、踩点、图片变卡点、节拍视频、BPM、鬼畜卡点、TVC卡点、节奏剪辑、beat sync、image to beat、BPM、rhythm edit、glitch、trap、TETO、product TVC beat时使用。"
---

# Image-to-Beat Motion Video · Image-to-Beat Motion Video

维度：特效模板 · 价值：high · 适用输入：reference-image

## 做法

- BPM-banded prompt examples (>120 EDM, 80-120 pop, <80 lo-fi, 93BPM dark trap); subject-type labeling (ANIMAL ground-level tracking, VEHICLE low look-up); dull-light detection; handheld micro-shake
- 原流程阶段：spec (mode TETO vs product TVC) → reference analysis & subject labeling → music (text_to_instrumental) → segments by BPM → video generation → super resolution → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：beat-synced clip 18-30s 9:16；时长参考 18s (30s TVC)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：handheld-micro-shake+film-grain、no-music+no-subtitles、no-subtitles、shot-continuity。

## 节点配方

```text
image(参照) → camera → video-generate(i2v)
```

## 触发词

卡点视频 · 踩点 · 图片变卡点 · 节拍视频 · BPM · 鬼畜卡点 · TVC卡点 · 节奏剪辑 · beat sync · image to beat · BPM · rhythm edit · glitch · trap · TETO · product TVC beat

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
