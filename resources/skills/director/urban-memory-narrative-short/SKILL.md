---
name: urban-memory-narrative-short
description: "Urban Memory Narrative Short / Urban Memory Narrative Short（题材形式）：Scene elements carry social information (geography, era, light, signifiers); 16:9 or 4:3/2.35:1 to emphasize oppression/intimacy; low saturation not mandatory 当用户提到城市记忆、都市叙事、人物故事、生活短片、故事前提、时代记忆、情感叙事、urban memory、city narrative、story premise、social information carriers、narrative short、emotional dilemma时使用。"
---

# Urban Memory Narrative Short · Urban Memory Narrative Short

维度：题材形式 · 价值：med · 适用输入：script

## 做法

- Scene elements carry social information (geography, era, light, signifiers); 16:9 or 4:3/2.35:1 to emphasize oppression/intimacy; low saturation not mandatory
- 原流程阶段：story premise (parse or card-guided) → spec → storyboard → character/scene elements → start frame by shot type → narration/BGM → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：narrative short 1-3 min；时长参考 1-3 min (14-15s shots)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、sample-then-full。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

城市记忆 · 都市叙事 · 人物故事 · 生活短片 · 故事前提 · 时代记忆 · 情感叙事 · urban memory · city narrative · story premise · social information carriers · narrative short · emotional dilemma

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
