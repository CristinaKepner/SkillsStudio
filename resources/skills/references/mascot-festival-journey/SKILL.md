---
name: mascot-festival-journey
description: "生成一部以可爱吉祥物为主角的节日主题3D动画短片，包含宏大场景引入、角色跟随、趣味变身和第一人称互动收尾。适用于IP宣发或节日营销。"
---

# 节日吉祥物奇幻漫游

通过平滑运镜、无缝变身与第一人称互动，打造极具视觉连贯性和沉浸感的3D动画风格奇幻短片。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要制作节日营销宣传视频
- 想展示品牌IP形象或吉祥物
- 需要具有皮克斯风格的高质量3D动画短片

## Inputs

- 节日或场景主题 (festival_theme, 如：万圣节小镇、圣诞村)
- 标志性道具 (festival_prop, 如：南瓜灯、圣诞树)
- 吉祥物外观描述 (mascot_description, 如：戴皇冠的可爱雪人)
- 互动道具 (interaction_prop, 如：冰淇淋、糖果)

## Workflow

1. 生成环境引入 (Hook)：以{festival_prop}的特写为前景，利用视频大模型设置拉远(Pull out)运镜，展现完整的{festival_theme}。
2. 生成角色跟随 (Character Intro)：使用角色一致性垫图，生成{mascot_description}在街道上行走或漂浮的镜头，保持3D动画质感。
3. 生成趣味变身 (Transformation)：设计一个情境，生成{mascot_description}改变外观（如披上白布/戴上帽子）的前后视频片段并拼接。
4. 生成互动收尾 (POV Payoff)：生成第一人称视角打开门的镜头，与门外的{mascot_description}分享{interaction_prop}，随后镜头可接一个宏大全景作为结尾。

## Techniques

- **前景拉开建立镜头 (Foreground Reveal)**：1. 生成一张带有巨大节日符号物品作为前景、背景为场景全貌的图像。2. 在视频生成工具中使用镜头控制（Camera Control），设置‘Pull out’（拉远）和‘Pan’（平移），让前景物品移出画面，展现宏大背景。（见镜头 1）
- **第一人称开门互动转场 (POV Door Reveal)**：1. 构图采用第一人称视角（POV），画面包含门把手或门框。2. 门打开后展现主体角色和背景。3. 可在前景加入第一人称的手持道具与角色进行呼应，增强代入感。（见镜头 7）
- **符号化无缝变身 (Symbolic Transformation)**：1. 保持背景环境一致。2. 引入一个简单的物理道具（如白布、帽子）。3. 通过图生视频工具生成‘穿戴前’和‘穿戴后’两段视频，利用动作的相似性在剪辑软件中进行硬切或使用Morph转场。（见镜头 5）

## Structure of the reference

- Format: 16:9, 21.04 s, 7 shots — 舒缓流畅，长镜头与平滑切换结合
- Hook: 镜头从巨大的发光南瓜灯前景拉开，瞬间展现充满节日氛围的奇幻小镇，随后无缝引出萌趣主角。
- Beats: 环境引入 (Hook) → 主角登场与跟随 (Character Intro) → 情绪转折与变身 (Transformation) → 第一人称互动与升华收尾 (POV Payoff)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.8 | WS | pull out and pan right | open | 建立世界观，营造浓厚的节日氛围，利用前景遮挡拉开形成视觉冲击。 |
| 2 | 3.8–5.4 | MS | pan left / tracking | cut | 主角登场，展示其在环境中的状态。 |
| 3 | 5.4–7.0 | MS | pull out | cut | 拉近观众与主角的情感距离，展示角色正面特征。 |
| 4 | 7.0–8.9 | MCU | static | cut | 提供角色的特写停顿，为后续的剧情转折做铺垫。 |
| 5 | 12.0–16.4 | MS | static | cut | 叙事转折，通过轻量化的符号（白布）完成角色的趣味变身。 |
| 6 | 16.4–20.2 | MS | pan right / tracking | cut | 引导视线和空间位置，衔接下一个开门互动的场景。 |
| 7 | 52.0–60.0 | EWS | push in then fast pull out | cut | 通过第一人称互动增强沉浸感，用极其宏大的拉远镜头完成情绪升华和视觉收尾。 |

## Prompt templates

### hook_reveal

```text
Extreme close up of a glowing {festival_prop}, camera pulls back and pans right to reveal a bustling {festival_theme} at night, Disney Pixar 3D animation style, warm glowing lights, magical atmosphere, 8k, highly detailed --ar 16:9
```

### character_follow

```text
A cute {mascot_description} moving down a {festival_theme} street, tracking shot, pedestrians in the background, soft bokeh, Pixar style 3D render, masterpiece --ar 16:9
```

### pov_ending

```text
POV shot, opening a wooden door to reveal a {festival_theme}, a cute {mascot_description} is holding a {interaction_prop}, a POV hand holding a {interaction_prop} in the foreground, cinematic lighting, 3D animation style --ar 16:9
```

## QA checklist

- 视觉风格是否统一为高质量的3D动画（皮克斯/迪士尼）质感？
- Hook镜头的前景拉开是否流畅，没有出现画面扭曲变形？
- 主角的外观在不同镜头中是否保持了基本的一致性？
- 第一人称视角（POV）的比例和透视关系是否合理且具有代入感？

## Pitfalls

- AI视频生成时角色的3D结构容易崩坏，建议在图生图阶段就固定好严格的参考特征。
- 大幅度运镜（如最后的极速拉远飞升）极易产生AI幻觉或画面融化，建议分段生成（开门特写+极广全景）并在后期软件中使用遮罩或过渡效果进行拼接。

## Likely tools

Midjourney v6, Kling / Runway Gen-2 / Luma Dream Machine, CapCut — 先使用Midjourney结合角色参考（Character Reference）生成风格高度一致的3D动画关键帧 -> 将关键帧导入视频大模型（如Kling或Runway），利用Prompt和运镜控制生成平滑的动态视频 -> 在CapCut中进行拼接、节奏微调并添加音效。 (confidence: high)

## Open questions

- 变身镜头（Shot 5）是完全由AI单次生成的连贯动作，还是通过剪辑将两段相似构图的视频拼接而成的假象？
- 原视频由于缺乏音轨，无法确认具体的配乐风格和是否使用了配音/拟音设计。
- 最后飞升的宏大镜头是否结合了后期的缩放（Zoom）特效，还是完全由AI模型的运镜参数（Camera movement）生成的。


## 来源

逆向自一条赛事作品。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
