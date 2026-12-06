---
name: narrative-short-film-voice-reference
description: "Narrative Short Film (Voice Reference) / Narrative Short Film (Voice Reference)（流程骨架）：Shot format: Scene + Story & Performance (dialogue) + Camera Language; internal cuts with timing markers (Shot1 0-4s...); uploaded script must be followed strictly 当用户提到叙事短片、音色参考、配音、剧本转视频、对白短片、角色音色、带台词的短片、narrative short、voice reference、dialogue、script upload、character voice、short film、internal cuts时使用。"
---

# Narrative Short Film (Voice Reference) · Narrative Short Film (Voice Reference)

维度：流程骨架 · 价值：med · 适用输入：script

## 做法

- Shot format: Scene + Story & Performance (dialogue) + Camera Language; internal cuts with timing markers (Shot1 0-4s...); uploaded script must be followed strictly
- 原流程阶段：script acquisition (upload parse or card-guided collection) → spec → storyboard → elements → voice reference key_element_audio → shots → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：narrative short 30s-5min；时长参考 30s - 5 min；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、handheld-micro-shake+film-grain、natural-language-prompt-formula、no-subtitles、sample-then-full、shot-continuity、timed-cut-markers、user-plot-fidelity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

叙事短片 · 音色参考 · 配音 · 剧本转视频 · 对白短片 · 角色音色 · 带台词的短片 · narrative short · voice reference · dialogue · script upload · character voice · short film · internal cuts

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
