---
name: multi-panel-grid-to-video-generation
description: "多格分镜图成片 / Multi-panel grid to video（流程骨架）：每个镜头先出一张多格合成图，把该镜内部所有小段放进同一画布，格边界清晰，用印在格上的序号表示故事顺序（格的位置不代表顺序）。 当用户提到九宫格、多格、分格、宫格、多镜合成图、grid、multi-panel、contact sheet、multi-cut sheet时使用。"
---

# 多格分镜图成片 · Multi-panel grid to video

维度：流程骨架 · 价值：med · 适用输入：idea、reference-image

## 做法

- 每个镜头先出一张多格合成图，把该镜内部所有小段放进同一画布，格边界清晰，用印在格上的序号表示故事顺序（格的位置不代表顺序）。
- 同一张合成图里保持同一光源与色温，角色与场景引用元素图，保证跨格一致。
- 镜头视频以这张合成图为参考生成；元素、合成图、视频、音轨之间逐批确认。

## 节点配方

```text
views → image-generate(多格合成图) → video-generate(i2v)
```

## 触发词

九宫格 · 多格 · 分格 · 宫格 · 多镜合成图 · grid · multi-panel · contact sheet · multi-cut sheet

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown。由 SkillsLab 导出，规则经过整理。
