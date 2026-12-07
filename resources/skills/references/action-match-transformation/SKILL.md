---
name: action-match-transformation
description: "基于特定触发动作制作跨风格/跨时空的变装视频。适用于Cosplay、国风展示或奇幻特效转场。"
---

# 动作触发古风变装

通过相同的吹笛动作，将现代日常场景无缝切入华丽的古风奇幻场景。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想做一个变装视频
- 帮我把这个日常动作接上古装
- 制作一个魔法变身效果

## Inputs

- 包含触发动作的日常原视频
- 目标风格描述
- 目标角色服饰

## Workflow

1. 接收原视频，提取触发动作的高潮帧作为垫图。
2. 提取垫图人物骨骼姿态。
3. 根据目标风格重写提示词，保持姿态一致，强调特效与光影。
4. 生成目标风格视频片段。
5. 将原视频与生成视频在动作点硬切连接。

## Techniques

- **动作匹配转场 (Action Match Cut)**：选取原视频中动作最具特征的一帧（如笛子靠嘴），作为第二段AI生成的起始参考姿态，在剪辑时进行硬切对齐。（见镜头 1, 2）
- **极度反差风格化**：保持人物核心动作不变，将背景、服装、光影进行彻底替换（日常->奇幻），形成强烈视觉冲击。（见镜头 1, 2）

## Structure of the reference

- Format: 9:16, 10.04 s, 2 shots — 慢速，约6剪/分钟
- Hook: 女孩在客厅熟练地旋转长笛，建立即将吹奏的动作期待。
- Beats: 日常展示 → 动作触发 → 华丽变装 → 氛围展示

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.5 | MS | static | open | 建立基准现实场景，为后续转场铺垫关键动作。 |
| 2 | 3.5–10.0 | WS | pull out | match cut | 揭示变装结果，展示奇幻华丽的视觉效果。 |

## Prompt templates

### target_style_generation

```text
A beautiful person holding {prop} in {action_pose}, wearing {target_clothing}, {target_background}, glowing particles, cinematic lighting, 4k, ultra detailed, camera slowly pulling out.
```

## QA checklist

- 前后两段视频的动作衔接是否连贯？
- 画面风格和光影的差异是否足够大？
- 主体在画面中的比例是否保持一致？

## Pitfalls

- 前后人物面部特征差异过大导致出戏。
- 由于姿态未完全对齐导致转场生硬跳跃。

## Likely tools

豆包AI (Doubao/Jimeng) — 大概率为实拍视频转绘(V2V)，或取实拍结尾帧结合特定姿态控制(如ControlNet)进行图生视频，最后在剪辑软件中对齐拼接。 (confidence: high)

## Open questions

- 原视频前半段是纯实拍还是AI生成。
- 是否使用了精准的动作捕捉或ControlNet辅助对齐。
- 原片的具体背景音乐和音效搭配。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
