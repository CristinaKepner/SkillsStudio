---
name: cozy-ai-vlog-creator
description: "治愈系 AI vlog / Cozy AI vlog（题材形式）：先锁全局参数：主题方向、美术风格、色板、光线偏好、画幅（默认 9:16）、是否系列及集数、语言；之后所有阶段以此为锚。 当用户提到vlog、日常、治愈、探店、一天、生活记录、慢生活、vlog、daily life、cozy、day in the life、slow living时使用。"
---

# 治愈系 AI vlog · Cozy AI vlog

维度：题材形式 · 价值：med · 适用输入：idea、reference-image

## 做法

- 先锁全局参数：主题方向、美术风格、色板、光线偏好、画幅（默认 9:16）、是否系列及集数、语言；之后所有阶段以此为锚。
- 关键元素：主角（含服装变体）、所有场景、关键道具；先出主角与服装变体参考图、再出各场景背景图，再逐镜生成（同时引用角色+场景图）。
- 镜头碎片化：每段 3–5 秒，半主观/第一人称视角，手持微晃，自然光，贴近生活物件；旁白口语化，BGM 轻松。

## 节点配方

```text
text(参数) → views(主角) → image-generate(场景) → camera(手持) → video-generate
```

## 触发词

vlog · 日常 · 治愈 · 探店 · 一天 · 生活记录 · 慢生活 · vlog · daily life · cozy · day in the life · slow living

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown。由 SkillsLab 导出，规则经过整理。
