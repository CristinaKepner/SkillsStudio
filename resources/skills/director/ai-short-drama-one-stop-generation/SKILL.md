---
name: ai-short-drama-one-stop-generation
description: "AI 短剧一站式生产 / AI short drama one-stop（题材形式）：开工前确认三件事：当前进度（从零还是已有产出）、已有资产（剧本/分镜/概念图先上传绑定，不重做）、输出语言。 当用户提到短剧、竖屏、连续剧、一集、每集、反转、霸总、穿越、漫剧、short drama、vertical drama、episode、micro drama、web series时使用。"
---

# AI 短剧一站式生产 · AI short drama one-stop

维度：题材形式 · 价值：med · 适用输入：script、idea

## 做法

- 开工前确认三件事：当前进度（从零还是已有产出）、已有资产（剧本/分镜/概念图先上传绑定，不重做）、输出语言。
- 先从剧本抽角色、场景、关键道具并判定类型，再写全局参数（画幅默认 9:16、目标时长、画风基调、语言）。
- 登记所有关键元素，把剧本拆成有序镜头表，并规划 BGM 与旁白层；先出角色设定图与场景概念图再出镜头。
- 短剧节奏：前 3 秒钩子，每 15–20 秒一个信息增量或反转；对白镜头用正反打，台词逐字写进镜头。

## 节点配方

```text
text(剧本) → table(角色/场景/道具) → views → image-generate(设定图) → table(镜头表) → video-generate ; if(连续性) → image-edit
```

## 触发词

短剧 · 竖屏 · 连续剧 · 一集 · 每集 · 反转 · 霸总 · 穿越 · 漫剧 · short drama · vertical drama · episode · micro drama · web series

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown。由 SkillsLab 导出，规则经过整理。
