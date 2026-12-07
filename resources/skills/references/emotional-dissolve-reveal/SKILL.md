---
name: emotional-dissolve-reveal
description: "当用户需表现强烈情绪释放并交代背景故事时使用。通过生成特写和中景两个片段，并指导使用长叠化剪辑，实现内在情感与外部现实的唯美过渡。"
---

# 情绪释放与叠化转场

通过从面部特写到包含叙事线索的中景叠化转场，完成情绪的升华与背景交待。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 表达喜极而泣、释然等复杂情绪收尾时
- 需要将人物内心状态与外部线索平滑连接时

## Inputs

- 主角特征
- 核心情绪
- 线索道具或环境

## Workflow

1. 生成提示词A：创建主角处于核心情绪的极致面部特写。
2. 生成提示词B：创建主角情绪平复的中景，画面包含线索道具。
3. 输出剪辑建议：指示用户将两段视频以2-3秒的叠化（Dissolve）连接。

## Techniques

- **情绪递进式叠化转场**：在剪辑中，将情绪最高点的特写片段与平复情绪、交代环境的中景片段叠加。使用2-3秒的交叉溶解（Cross Dissolve），让特写的残影短暂保留在环境之上，形成心理与现实的交织。（见镜头 1）

## Structure of the reference

- Format: 16:9, 7.34 s, 1 shots — 舒缓延展
- Hook: 极具感染力的喜极而泣面部特写，瞬间抓住观众同理心。
- Beats: 情绪顶点 → 画面叠化 → 释然与线索揭示

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 12.0–19.3 | CU转MS | 固定 | open | 将内在浓烈情绪外化，并自然过渡到交代故事起因的客观环境。 |

## Prompt templates

### 情绪特写

```text
Extreme close-up of {subject}, showing intense {emotion}, eyes welling up, warm cinematic lighting, high detail.
```

### 环境线索

```text
Medium shot of {subject} sitting in {environment}, feeling relieved and peaceful. A {prop_clue} is visible, matching lighting from previous shot, cinematic composition.
```

## QA checklist

- 两段素材的光影方向和色调是否一致？
- 线索道具（如屏幕文字）是否清晰且符合逻辑？

## Pitfalls

- 前后画面光比反差过大，导致叠化过程显得脏乱。
- 特写情绪不够饱满，缺乏转场前的情感张力。

## Likely tools

Midjourney, Kling或Runway Gen-2, CapCut — 先分别生成特写和中景两段高质量视频，然后在剪辑软件中通过交叉溶解转场拼接。 (confidence: high)

## Open questions

- 不确定这是单条Prompt直接生成的内置转场，还是后期剪辑拼接（推测为后者）。
- 无音频，无法确认音效对情绪渲染的具体辅助作用。


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
