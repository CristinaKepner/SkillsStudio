---
name: replicate-prompt-videos
description: "Replicate 视频提示词分层法 / Replicate prompt-videos（工种方法）：分层顺序：主体→场景→动作→风格→镜头→构图→氛围（含声音）；一层一句短句。 当用户提到提示词、怎么写 prompt、多镜头时间码、首尾帧、莫名出现字幕、图生视频怎么写、提示词优化、prompt、video prompt、multi-shot prompt、first and last frame、subtitles appeared、prompt enhancer时使用。"
---

# Replicate 视频提示词分层法 · Replicate prompt-videos

维度：工种方法 · 价值：high · 适用输入：any

## 做法

- 分层顺序：主体→场景→动作→风格→镜头→构图→氛围（含声音）；一层一句短句。
- 风格词同时改变运动方式（黏土=顿挫，动画=流畅）；用导演/摄影师简写定锚（Michael Mann、Deakins）；加颗粒/VHS 避免过干净的 AI 感；更稳的是先出一张风格帧当首帧。
- 镜头运动必须写：静止就写 static；位置带情绪（低角度=权力）；转场必须写明（硬切、甩镜、snap cut、无缝变形），不写就会被即兴。
- 多镜用 [0-4s]/[4-9s] 时间码并写转场词；景别递进 wide→medium→close→extreme close 对应 0-3/3-7/7-12/12-15 秒。
- i2v 只描述变化，不复述图里已有的；明确「保持不变」的部分；参考用 [Image1]/[Audio1] 编号，顺序等于接线顺序。
- 十坑清单：没写声音、对白与时长不匹配、没说保持什么不变、同一提示词重复出近似结果、没写镜头、字幕污染、画幅不符。

## 节点配方

```text
text(约束) → image(参照 Image1) → camera → video-generate(多镜时间码)
```

## 触发词

提示词 · 怎么写 prompt · 多镜头时间码 · 首尾帧 · 莫名出现字幕 · 图生视频怎么写 · 提示词优化 · prompt · video prompt · multi-shot prompt · first and last frame · subtitles appeared · prompt enhancer

## 来源

外部技能仓库（只借规则，不复制原文） · 许可：Apache-2.0。由 SkillsLab 导出，规则经过整理。
