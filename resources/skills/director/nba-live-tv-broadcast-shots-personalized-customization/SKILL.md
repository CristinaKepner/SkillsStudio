---
name: nba-live-tv-broadcast-shots-personalized-customization
description: "NBA Live TV Broadcast Shots (Personalized Customization) / NBA Live TV Broadcast Shots (Personalized Customization)（特效模板）：Broadcast look: telephoto feel, arena light, slight compression/interlacing, natural glance behavior (court -> camera -> court) 当用户提到NBA、篮球直播、场边直播、转播镜头、球场观众、直播画面、把我放进NBA、NBA broadcast、courtside、live TV、sports broadcast look、crowd shot、broadcast nameplate、personalized时使用。"
---

# NBA Live TV Broadcast Shots (Personalized Customization) · NBA Live TV Broadcast Shots (Personalized Customization)

维度：特效模板 · 价值：low · 适用输入：reference-image

## 做法

- Broadcast look: telephoto feel, arena light, slight compression/interlacing, natural glance behavior (court -> camera -> court)
- 原流程阶段：precheck (selfie + nameplate) → broadcast still (GPT Image 2) → 15s video using still as start_frame；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：15s courtside broadcast clip；时长参考 15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、no-music+no-subtitles、no-subtitles。

## 节点配方

```text
image(参照) → camera → video-generate(i2v)
```

## 触发词

NBA · 篮球直播 · 场边直播 · 转播镜头 · 球场观众 · 直播画面 · 把我放进NBA · NBA broadcast · courtside · live TV · sports broadcast look · crowd shot · broadcast nameplate · personalized

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
