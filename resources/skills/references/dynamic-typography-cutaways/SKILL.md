---
name: dynamic-typography-cutaways
description: "为口播视频添加居中动态逐字字幕，并在关键节点插入带白色边框的快节奏B-roll闪现，以极高信息密度吸引观众。"
---

# 动态排版与画中画B-roll剪辑法

通过侧光口播、动态排版字幕与带白边的快速B-roll闪现，保持高信息密度与视觉吸引力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作硬核知识分享或观点输出视频
- 需要提升观众停留时间与完播率
- 口播画面单一，需要视觉辅助刺激

## Inputs

- 主口播视频及音频
- 补充说明的B-roll视频或图片
- 品牌主题色或强调色

## Workflow

1. 识别口播音频，生成居中对齐的单字/短语字幕序列。
2. 定位文案中的重音与核心词，应用强调色并放大字号。
3. 挑选与核心词对应的B-roll素材，缩放至80%，底层添加纯白背景框。
4. 将画中画B-roll裁剪至0.5-1.5秒，精准对齐该核心词的发音时间插入轨道。
5. 在内容模块切换处，插入1秒时长的纯主题色背景卡片及序号文字。

## Techniques

- **动态逐字排版 (Kinetic Typography)**：提取口播音频文案，使用剪辑软件的自动字幕功能，设置为单字或短语居中弹出。将表达情绪或重点的词汇单独调整字号（放大）和颜色（如红色）。（见镜头 1）
- **带边框画中画B-roll (Bordered B-roll Flash)**：将补充说明的B-roll素材缩放至屏幕的70-80%，底层添加纯白色背景图层形成边框。将片段裁剪至0.5-1.5秒，紧密贴合单个单词的发音节奏插入。（见镜头 2, 5, 6, 7）
- **高对比纯色卡片转场 (Solid Card Transition)**：在论点切换时，插入0.5-1秒的高饱和度纯色背景（如克莱因蓝），配合巨大的序号或引导词，形成强烈的视觉断点。（见镜头 4）

## Structure of the reference

- Format: 9:16, 14.4 s, 7 shots — 快节奏，约29剪切/分钟
- Hook: 暗调背景下的人物侧光口播，配合随语音跳跃放大的中心字幕，瞬间抓住注意力。
- Beats: 痛点陈述 (口播+动态字幕) → 论点过渡 (纯色数字卡片) → 快速论证 (画中画B-roll+单字字幕)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 8.7–15.8 | MCU | static | open | 建立语境并陈述核心痛点。 |
| 2 | 20.6–22.0 | CU | static | cut | 视觉化展示工作场景。 |
| 3 | 22.0–24.4 | MCU | static | cut | 延续叙事，场景切换防视觉疲劳。 |
| 4 | 24.4–25.2 | CU | static | cut | 结构化叙事，提示新要点。 |
| 5 | 25.2–26.4 | ECU | static | cut | 快速B-roll维持节奏。 |
| 6 | 26.4–27.1 | MS | static | cut | 展示幕后制作过程。 |
| 7 | 27.1–28.0 | CU | static | cut | 展示最终结果，闭环叙事。 |

## Prompt templates

### b-roll_visuals

```text
Cinematic close-up of {subject_matter}, suitable for a quick cutaway, clean composition, high definition.
```

## QA checklist

- 字幕弹出是否与语音节奏完美咬合？
- 画中画B-roll是否留有明显的白色边框？
- B-roll闪现时间是否控制在1.5秒以内避免拖沓？
- 关键词是否获得了充分的视觉强调？

## Pitfalls

- 字幕动画过于花哨导致阅读困难。
- B-roll插入时机不对，破坏了原有的语音节奏。
- 口播背景杂乱，削弱了侧光的高级感与字幕的清晰度。

## Likely tools

CapCut, Premiere Pro — 实拍口播与B-roll -> 粗剪并去除停顿 -> 识别语音生成动态字幕 -> 调整字幕排版与颜色 -> 将B-roll素材制作成画中画并对齐字幕插入 -> 添加转场卡片 (confidence: high)

## Open questions

- 具体的字幕动画预设来自哪个特定剪辑软件（CapCut的预设概率大）。
- 是否使用了细微的SFX（音效）来增强字幕的打击感，因原始音频未提供音量细节无法确诊。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
