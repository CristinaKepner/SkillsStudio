---
name: anthropomorphic-plant-band
description: "将植物或无生命物体转化为具有人类动作、表情并使用人类道具的角色，适合奇幻、幽默题材。"
---

# 拟物角色乐队与开口演唱

将真实场景中的植物通过拟人化处理，赋予人类面部特征与动作，营造超现实的趣味感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要让植物或水果唱歌
- 想让非生物组建乐队
- 制作超现实趣味短片

## Inputs

- 主体植物或物体
- 人类行为和道具
- 场景与光影

## Workflow

1. 生成带有道具（如麦克风/乐器）的主体静态特写与全景图像。
2. 利用图生视频工具生成基础物理动态（风吹、摆动）。
3. 对特写镜头使用面部融合或提示词，让主体长出嘴巴并模拟发声。
4. 生成主体利用自身结构（如叶片、果皮）模仿人类动作（如捂脸、挥手）的收尾镜头。

## Techniques

- **拟物角色开口 (Anthropomorphic Lip-sync)**：1. 生成物体与麦克风的静态特写。2. 使用AI对口型工具或视频生成模型的面部控制功能，在非人脸区域映射嘴部动画。（见镜头 2）
- **植物肢体化动作 (Plant Limb Articulation)**：通过提示词强制将植物的器官（如叶片、枝干）描述为具有人类关节功能的肢体（如“用叶子像手一样捂住脸”）。（见镜头 4）
- **跨物种乐器演奏融合**：在图像生成阶段，使用ControlNet或精确的结构提示词，将人类乐器（吉他、鼓）挂载或放置在植物的特定结构上。（见镜头 3）

## Structure of the reference

- Format: 16:9, 15.04 s, 4 shots — 舒缓，每分钟约12切
- Hook: 阳光下的向日葵前立着麦克风，预示着反常规的表演即将开始。
- Beats: 悬念设置 (麦克风建立期待) → 核心展示 (向日葵开口唱歌) → 场景扩展 (向日葵乐队全景) → 趣味收尾 (绿叶遮面谢幕)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.2 | MS | push in | open | 建立场景与悬念。 |
| 2 | 3.2–9.0 | CU | static | cut | 展现拟人化核心特征。 |
| 3 | 9.0–12.4 | MS | pan | cut | 扩展世界观，丰富画面元素。 |
| 4 | 12.4–15.0 | CU | static | cut | 拟人化动作收尾，增加趣味性。 |

## Prompt templates

### 主唱开口特写

```text
Close up of a {subject} in {environment}, a {prop} in front of it, its center morphs into a singing mouth, cinematic lighting, {lighting_style}.
```

### 乐队全景

```text
A group of {subject}s acting as a band in {environment}, one has a {instrument_1}, another is holding a {instrument_2}, photorealistic, {lighting_style}.
```

### 拟人化收尾动作

```text
Close up of a {subject}, it uses its {body_part} to cover its face like human hands, a {prop} in the foreground, {lighting_style}.
```

## QA checklist

- 主体是否保留了原有物种的质感？
- 面部特征（如嘴巴）与主体的融合是否自然？
- 道具的位置是否符合逻辑？

## Pitfalls

- AI可能会生成过度人类化、带有真人的肢体，失去拟物的趣味性。
- 非人脸区域的对口型可能识别失败，需要后期合成或多次抽卡。

## Likely tools

Midjourney, Kling, Runway Gen-3, Hedra — Midjourney生成带道具的植物静帧 -> 视频模型生成基础动态与全景 -> 专用Lip-sync模型处理特写镜头的嘴部动画 -> 剪辑软件组合 (confidence: medium)

## Open questions

- 具体使用的对口型模型是否为第三方独立工具（如Hedra），还是视频模型原生的提示词控制能力。
- 原始视频的音频内容及是否使用了AI配音技术。


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
