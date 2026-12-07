---
name: vid2vid-combat-restyling
description: "将普通真人格斗视频转换为特定主题（如中世纪、科幻）的电影级场景，保留原始武术动作，替换服装与背景环境。"
---

# 中世纪武打场景重绘

利用视频重绘（Vid2Vid）技术，将普通双人武打素材转换为中世纪风格的对决场景，保留原始动作。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要将素人武打视频包装成大片
- 改变现有动作视频的时代背景

## Inputs

- 原动作视频
- 目标风格描述
- 目标场景描述

## Workflow

1. 分析原视频动作捕捉关键帧
2. 应用用户定义的环境与服装提示词
3. 使用Vid2Vid模型渲染新视频
4. 检查动作连贯性

## Techniques

- **视频风格迁移 (Vid2Vid Restyling)**：1. 导入基础武打视频。2. 提取骨骼或深度特征。3. 输入目标风格提示词（如中世纪、皮甲）。4. 调整重绘幅度以保留原动作并替换外观。（见镜头 1, 2）

## Structure of the reference

- Format: 4:3, 8.1 s, 2 shots — 缓慢，每分钟7个镜头
- Hook: 两名身穿中世纪皮甲的战士在石堡上摆出硬核格斗姿态，气氛紧张。
- Beats: 对峙态势建立 → 试探性动作

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–5.3 | MS | static | open | 建立人物形象、服装风格与对决环境。 |
| 2 | 5.3–8.1 | MS | static | cut | 推进动作，打破静态对峙。 |

## Prompt templates

### restyling_prompt

```text
Two warriors fighting in {style} armor, taking a combat stance on {setting}, {lighting} lighting, highly detailed, realistic, cinematic.
```

## QA checklist

- 动作是否与原视频一致
- 服装和背景是否符合目标风格
- 画面是否出现严重的闪烁或肢体扭曲

## Pitfalls

- 重绘幅度过高导致动作变形
- 背景过于复杂导致人物边缘融合

## Likely tools

ComfyUI (AnimateDiff + ControlNet), DomoAI — 提取原视频动作特征 -> 结合中世纪提示词进行Vid2Vid重绘 -> 保持帧连贯性输出。 (confidence: high)

## Open questions

- 原视频的具体动作幅度
- 具体使用的Vid2Vid模型名称
- 是否包含音频


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
