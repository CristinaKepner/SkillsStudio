---
name: micro-fantasy-interaction
description: "生成微缩奇幻生物与现实世界（人物/宠物）进行物理互动的视频技能。适用于需要展示虚实结合、尺寸反差萌或魔法降临现实场景的需求。"
---

# 虚实结合：微缩奇幻生物与现实交互

通过微距特写与比例反差，展现微型奇幻生物与真实人物、宠物的生动物理交互。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 想展示微小奇幻生物
- 需要虚实结合的魔法场景
- 表现宠物与魔法元素的互动

## Inputs

- creature_description (奇幻生物的外观与材质)
- anchor_subject (现实互动对象，如手、猫、狗)
- interaction_action (生物施加的魔法动作及现实对象的反应)

## Workflow

1. 设定微距视角，构建微型生物与现实承载物的比例关系。
2. 强化材质对比：生物的奇幻质感（发光、半透明）对比现实主体的真实纹理。
3. 设计交互动作，明确要求AI生成现实主体的对应生理反应（如眯眼、躲避）。
4. 加入镜头拉远或平移，展示整体环境。

## Techniques

- **微缩比例反差构建**：将奇幻生物放置在具有明确尺寸认知的日常承载物（如手掌、桌面）上，通过微距镜头和浅景深强化微小感。（见镜头 1）
- **强制物理与视线交互**：在提示词中明确描述奇幻生物的动作（如喷火）和现实主体的生理反应（如眯眼、注视），迫使AI生成强关联的虚实互动。（见镜头 2）
- **动态运镜揭示环境**：利用运镜（如拉远、平移）从局部特写过渡到中景，将单一互动扩展为完整的故事场景。（见镜头 2）

## Structure of the reference

- Format: 16:9, 15.1 s, 2 shots — 极慢 (Very slow), ~4 cuts/min
- Hook: 极具质感的掌心微距特写中，一只晶莹剔透的微型蓝龙缓缓舒展双翼。
- Beats: 微距特写展示 → 生物动作起伏 → 跨次元物理交互 → 全景揭示

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–4.4 | CU | static | open | 建立微观比例、材质质感及奇幻基调。 |
| 2 | 4.4–15.1 | CU to MS | pull out, pan | cut | 通过真实的物理交互和视线交汇，增强奇幻元素的现实可信度。 |

## Prompt templates

### 微距起幅

```text
Macro close-up, a miniature {creature_description} standing on {anchor_subject}. Shallow depth of field, warm cinematic lighting, glowing details, photorealistic.
```

### 互动与揭示

```text
A tiny {creature_description} performs {interaction_action} towards a {anchor_subject}. The {anchor_subject} reacts naturally. Camera pulls back to reveal the surrounding environment. Cinematic, photorealistic integration.
```

## QA checklist

- 生物与现实对象的尺寸比例是否合理且保持一致？
- 现实对象对奇幻生物的动作是否有明显的自然反馈？
- 微距景深的模糊过渡是否自然，未造成主体崩坏？

## Pitfalls

- 多主体交互时AI容易发生肢体融合或手指畸变。
- 微型生物的光源未在现实对象上产生正确的光斑或阴影映射。
- 运镜幅度过大导致环境结构变形。

## Likely tools

Seedance, Midjourney — 大概率先用Midjourney生成高质量的微距奇幻生物与人物/动物互动的关键帧，再输入Seedance进行图生视频及运镜控制。 (confidence: high)

## Open questions

- 是否使用了参考图（Image-to-Video）还是纯文生视频。
- 镜头2中高度动态的拉远运镜是单次生成还是多段合成的。
- 角色面部特征是否使用了特定的名人垫图（神似埃迪·雷德梅恩）。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
