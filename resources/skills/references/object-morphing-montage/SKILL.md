---
name: object-morphing-montage
description: "创建通过AI形变无缝连接多个微距特写物件的长镜头，用于表达回忆、时间流逝或梦境。当用户要求“无缝转场”、“物品演变”或“怀旧蒙太奇”时触发。"
---

# 怀旧物件形变蒙太奇

通过高质感的微距特写与AI形变无缝转场，将不同的怀旧物件连接，营造沉浸式的意识流氛围。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 表现时间流逝
- 意识流或梦境叙事
- 展示系列相关的物件

## Inputs

- 主题氛围
- 起始物件
- 中间/结束物件

## Workflow

1. 设计一组具有共同视觉元素（如水滴、特定光影）的物件序列
2. 编写包含形变指令的视频生成提示词，强调微距和质感
3. 生成带有极浅景深的高细节视频
4. 后期连接并添加环境与动作音效

## Techniques

- **AI物件形变长镜头**：利用视频生成工具的图生视频或提示词演变功能，在单次生成中输入多个主体的连续变化（如玩偶->写信->茶杯），或通过后期软件交叉溶解，形成无缝超现实转场。（见镜头 2）
- **高质感微距特写**：在提示词中强调“Extreme close-up”、“macro photography”，并指定具有反光或纹理的材质（如水滴、纸张、陶瓷）结合侧逆光。（见镜头 2）

## Structure of the reference

- Format: 16:9, 8.3 s, 2 shots — 舒缓，7.93 cuts/min
- Hook: 两个孩童在复古建筑前奔跑，迅速将观众拉入纯真的童年回忆。
- Beats: 童年奔跑 (铺垫) → 雨中递送 (发展) → 书信书写 (形变转场) → 茶杯特写 (情绪落点)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–1.1 | WS | pan | open | 设定年代背景与纯真基调。 |
| 2 | 1.1–8.3 | CU | static with AI morph | cut | 用象征性物件串联记忆，渲染怀旧与思念情绪。 |

## Prompt templates

### Morphing Transition

```text
Extreme close up, {mood} atmosphere, smooth morphing transition from {object_1} to {object_2}, macro photography, shallow depth of field, high texture, {lighting} lighting, cinematic.
```

## QA checklist

- 物件是否发生平滑的形变转场？
- 镜头是否保持微距和浅景深？
- 光影与质感是否连贯统一？

## Pitfalls

- 形变过程过于突兀或产生崩坏的伪影
- 不同物件的色彩和光影差异过大，导致割裂感

## Likely tools

Midjourney, Seedance — Midjourney生成关键帧 -> Seedance图生视频及形变生成 -> CapCut拼接调色与音效设计 (confidence: medium)

## Open questions

- 确切的AI生成模型是原生支持长时形变，还是在后期软件中通过融图叠化实现
- 背景音乐的具体情感基调与配器


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
