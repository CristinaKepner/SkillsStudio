---
name: absurd-pov-monologue
description: "生成一个极端仰拍的第一人称视角视频，主体在特定情境下使用荒谬道具并对镜头独白，用于制作反差喜剧短视频。"
---

# 荒谬第一人称视角独白

通过极端的仰拍第一人称视角和荒谬的道具互动，打破常规预期，制造强烈的喜剧压迫感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要制作具有强烈代入感的POV搞笑视频
- 想要通过视角和道具反差吸引注意力

## Inputs

- 情境设定 (Scenario context)
- 角色外观 (Character appearance)
- 荒谬道具 (Absurd prop)

## Workflow

1. 分析情境，确定能产生最大反差的道具和背景。
2. 构建图像提示词，强制使用极端仰拍视角和广角镜头效果。
3. 构建视频提示词，描述主体与道具的互动及直视镜头的动作。
4. 指导用户添加POV格式的字幕。

## Techniques

- **极端仰拍POV (Extreme Low Angle POV)**：1. 将摄像机放置在极低的位置（如模拟躺下的人的视线）。2. 让主体从正上方俯视镜头。3. 使用广角镜头增加面部畸变和压迫感。（见镜头 1）
- **场景元素错置 (Contextual Displacement)**：1. 设定一个特定的情境（如看牙医）。2. 引入完全不属于该情境的道具（如酒瓶）。3. 主体以极其自然、严肃的态度使用该道具，形成反差。（见镜头 1）

## Structure of the reference

- Format: 9:16, 7.42 s, 1 shots — 一镜到底，无剪辑
- Hook: 极端的仰拍视角加上头顶巨大的柔光箱网格，瞬间建立一种被审视的压迫感和好奇心。
- Beats: 建立极端视角 → 荒谬道具互动 → 直视镜头独白

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 12.0–19.4 | CU | Static/Slight handheld | open | 将观众置于被动位置（如牙医椅上的病人），通过角色的反常行为制造喜剧效果。 |

## Prompt templates

### image_generation

```text
Extreme low angle POV shot, looking up at a {character_appearance}, holding a {absurd_prop}. The background is a ceiling with {scenario_context_details}. Wide angle lens distortion, realistic smartphone camera aesthetic, absurd comedy style.
```

## QA checklist

- 视角是否为明显的自下而上的仰拍？
- 主体是否俯视并直视镜头？
- 道具是否与设定的情境产生强烈的荒谬反差？

## Pitfalls

- 视角不够低，变成了普通的平拍，失去压迫感。
- 背景过于干净，缺乏交代情境的细节（如天花板、特定的灯光设备）。

## Likely tools

Midjourney, Kling, Runway Gen-2 — 由于画面具有强烈的实拍手机感，可能是实拍视频。若用AI复刻：先用Midjourney生成带有巨大柔光箱背景的仰拍人物图像，再导入视频模型生成说话和动作，最后在剪辑软件中添加POV字幕。 (confidence: medium)

## Open questions

- 原视频是纯实拍还是AI生成（手指细节有轻微融合现象，但整体极度逼真）
- 具体的法语台词内容和语气


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
