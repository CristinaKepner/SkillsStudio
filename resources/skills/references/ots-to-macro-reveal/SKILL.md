---
name: ots-to-macro-reveal
description: "自动化生成从过肩人物反应切入手部动作特写的两镜头组合。利用浅景深建立互动感，随后切入微距细节。适用于表达亲密关系、展示生活技能或爱好（如音乐、手工、烹饪）的叙事场景。"
---

# 浅景深过肩切微距特写

通过从带有前景遮挡的过肩互动镜头切入乐器演奏的微距特写，快速建立亲密且沉浸的生活氛围。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 想要展示两人亲密互动的氛围
- 需要引入一个具体的动作或爱好但不希望平铺直叙
- 营造温暖、沉浸的“生活感”视频片段

## Inputs

- scene_description (场景描述，如：温馨的卧室、咖啡馆)
- observer_features (观察者特征及表情，如：黑发女孩，微笑)
- performer_features (表演者/动作发出者特征，如：红发)
- specific_action (具体动作特写，如：弹吉他、手冲咖啡)

## Workflow

1. 分析用户输入的场景、人物和动作，提取核心视觉元素。
2. 构建第一镜提示词：过肩镜头，前景为{performer_features}的背影（极度虚化），背景为{observer_features}，处于{scene_description}中，强调暖光照明和电影感浅景深。
3. 构建第二镜提示词：微距特写，展示{specific_action}的手部或细节，背景极度虚化，光影风格需与第一镜保持一致。
4. 调用高品质图像生成API（如Midjourney）生成两张关键帧图像。
5. 调用视频生成API（图生视频），分别赋予人物微表情变化和动作细节的微动态。
6. 将第一镜和第二镜按顺序拼接输出。

## Techniques

- **过肩镜头与景深引导 (OTS & Shallow DOF)**：在画面构图中加入距离镜头极近的前景元素（如人物后脑勺、肩膀），并使用大光圈将其完全虚化，形成视觉框架，迫使观众的视线穿过前景，聚焦于清晰的背景主体上。（见镜头 1）
- **视线与动作的逻辑剪辑 (Action-Reaction Cut)**：不直接展示全景，而是先展示“看客”的反应（微笑、专注），随后直接硬切到被注视的具体动作（如弹琴的手、做咖啡的器具）的极度特写，利用观众的心理预期完成场景的拼图。（见镜头 1, 2）

## Structure of the reference

- Format: 16:9, 6.43 s, 2 shots — 舒缓，约18剪/分钟
- Hook: 温暖台灯下的注视与微笑，利用前景红发形成强烈的景深对比，迅速抓住观众注意力并建立情感连接。
- Beats: 人物互动展示 (过肩镜头) → 动作细节揭示 (微距特写)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.1 | MCU | static | open | 建立人物关系和空间氛围，利用浅景深引导观众将注意力集中在背景人物的情绪表达上。 |
| 2 | 3.1–6.4 | ECU | static | cut | 揭示前景人物正在进行的动作，解答上一镜头中背景人物微笑注视的原因，增加感官细节。 |

## Prompt templates

### shot1_ots_reaction

```text
Over-the-shoulder shot, back of head of a person with {performer_features} in the extremely blurred foreground. In the background, a person with {observer_features} is looking at the foreground person and reacting. Cozy {scene_description}, warm practical lighting, cinematic lighting, shallow depth of field, 8k, photorealistic.
```

### shot2_macro_action

```text
Extreme close-up, macro shot of {specific_action}. Extremely blurred background, warm cinematic lighting, matching the lighting of a cozy {scene_description}, highly detailed texture, 8k, photorealistic.
```

## QA checklist

- Shot 1 是否有明显的前景遮挡，且前景完全虚化？
- Shot 1 中背景人物的视线是否对准了前景人物？
- Shot 2 是否是极其紧凑的特写（Macro/ECU）？
- 两个镜头的光影氛围（色温、对比度）是否看起来属于同一个空间？

## Pitfalls

- Shot 1 前景人物不够虚化，导致画面失去重点，喧宾夺主。
- AI 视频生成 Shot 2 时手部结构容易变形，可能需要多次重试或规避过于复杂的手部动作。
- 两个镜头的光源方向不一致，导致硬切时产生视觉跳跃感。

## Likely tools

Midjourney (用于生成具有精确景深和光影的静态关键帧), Runway Gen-2 / Kling / Luma (用于将静态图像转化为带有微表情和手部微动的视频) — 提示词生成高质量静态图像 -> 筛选景深和光影匹配的图像 -> 使用图生视频模型分别生成反应镜头和手部特写 -> 在剪辑软件中硬切拼接。 (confidence: high)

## Open questions

- 在生成过程中是否使用了特定的角色一致性工具（如 Midjourney 的 --cref 或特定的 LoRA）。
- 手部特写镜头在视频生成阶段是否使用了 ControlNet 等控制技术来维持手指结构的稳定。
- 原视频是否存在隐藏的环境音效设计来强化沉浸感，因为当前分析基于无声文件。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
