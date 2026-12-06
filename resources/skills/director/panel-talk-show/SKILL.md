---
name: panel-talk-show
description: "Panel talk show / Panel talk show（题材形式）：Same official skeleton with audio before video; framing + chiaroscuro lighting; speaker template: camera + emotion + speaking state + physical action 当用户提到圆桌、脱口秀、访谈、对谈、多人对话、播客视频、辩论、谈话节目、panel talk show、roundtable、interview、debate、podcast video、multi-speaker、dialogue scene时使用。"
---

# Panel talk show · Panel talk show

维度：题材形式 · 价值：med · 适用输入：script

## 做法

- Same official skeleton with audio before video; framing + chiaroscuro lighting; speaker template: camera + emotion + speaking state + physical action
- 原流程阶段：spec → storyboard → element images → audio (narration/BGM) → keyframe per shot → shot video (keyframe + audio refs) → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：talk show up to 3 min；时长参考 3 min；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、lip-sync/dialogue-attribution、no-subtitles、video-prompt-dimensions。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

圆桌 · 脱口秀 · 访谈 · 对谈 · 多人对话 · 播客视频 · 辩论 · 谈话节目 · panel talk show · roundtable · interview · debate · podcast video · multi-speaker · dialogue scene

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
