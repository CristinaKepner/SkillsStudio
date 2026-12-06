---
name: korean-baseball-live-tv-broadcast-shots-personalized
description: "Korean Baseball Live TV Broadcast Shots (Personalized) / Korean Baseball Live TV Broadcast Shots (Personalized)（特效模板）：Two-step still -> video with screenshot as start_frame; broadcast look: telephoto, evening stadium light, slight compression/interlacing grain, natural crowd gaze 当用户提到棒球直播、韩国棒球、直播镜头、转播画面、看台观众、把我放进直播、体育转播、baseball broadcast、live TV、stadium crowd、kiss cam、broadcast name tag、sports broadcast、sideline、personalized时使用。"
---

# Korean Baseball Live TV Broadcast Shots (Personalized) · Korean Baseball Live TV Broadcast Shots (Personalized)

维度：特效模板 · 价值：med · 适用输入：reference-image

## 做法

- Two-step still -> video with screenshot as start_frame; broadcast look: telephoto, evening stadium light, slight compression/interlacing grain, natural crowd gaze
- 原流程阶段：precheck (selfie + name tag) → broadcast screenshot (GPT Image 2) → 15s sideline video from screenshot as start_frame；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：15s broadcast clip + still；时长参考 15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、no-music+no-subtitles、no-subtitles。

## 节点配方

```text
image(参照) → camera → video-generate(i2v)
```

## 触发词

棒球直播 · 韩国棒球 · 直播镜头 · 转播画面 · 看台观众 · 把我放进直播 · 体育转播 · baseball broadcast · live TV · stadium crowd · kiss cam · broadcast name tag · sports broadcast · sideline · personalized

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
