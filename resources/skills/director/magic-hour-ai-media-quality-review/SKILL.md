---
name: magic-hour-ai-media-quality-review
description: "Magic Hour AI 媒体审片 / Magic Hour AI media quality review（检查门禁）：技术信号（分辩率、帧率、黑场、音量、时长）与人工观看分开记录；身份/动作漂移必须真人审看，脚本只给信号。 当用户提到审片、质检、质量检查、验收、看成片、哪里不对、quality review、qc、review the output、what's wrong with this clip时使用。"
---

# Magic Hour AI 媒体审片 · Magic Hour AI media quality review

维度：检查门禁 · 价值：med · 适用输入：reference-video

## 做法

- 技术信号（分辩率、帧率、黑场、音量、时长）与人工观看分开记录；身份/动作漂移必须真人审看，脚本只给信号。
- 结论用 pass / fail / unverified 三态，unverified 不等于通过；每条问题附时间戳与证据帧。
- 生成式修改不保证像素级保真；精确裁剪/合成与生成式改画面是两类操作，分开选。

## 节点配方

```text
video → if(质量判断：pass/fail/unverified)
```

## 触发词

审片 · 质检 · 质量检查 · 验收 · 看成片 · 哪里不对 · quality review · qc · review the output · what's wrong with this clip

## 来源

外部技能仓库（只借规则，不复制原文） · 许可：MIT。由 SkillsLab 导出，规则经过整理。
