---
name: multi-stage-emotion-transition
description: "生成面部特写长镜头，展现人物情绪的连贯转变（如悲伤到喜悦），适用于反应镜头或情感高潮。"
---

# 复杂情绪微表情长镜头

通过浅景深特写长镜头，连续捕捉人物从隐忍含泪到喜极而泣的情绪转变。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 刻画复杂心理活动
- 高光情感释放时刻
- 观众或人物反应镜头

## Inputs

- 主体描述
- 初始情绪与动作
- 最终情绪与动作
- 背景环境

## Workflow

1. 设定起承转合的情绪节点。
2. 生成包含初始情绪特写的首帧图像。
3. 编写动作递进提示词生成动态视频。

## Techniques

- **连贯情绪与动作控制**：在提示词中按时间顺序列出情绪与动作的变化节点（如：起初...随后...最后...），引导图生视频模型生成连贯演变。（见镜头 1）
- **浅景深特写情绪隔离**：使用大光圈/浅景深（Shallow DoF）虚化背景干扰，将视觉焦点完全锁定在人物微表情上。（见镜头 1）

## Structure of the reference

- Format: 16:9, 7.04 s, 1 shots — 缓慢，0剪辑/分钟
- Hook: 特写镜头下眼眶含泪、双手交叠的紧张姿态迅速建立情感悬念。
- Beats: 凝望与隐忍 → 情绪释放与落泪 → 喜极而泣与鼓掌

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 8.0–15.0 | CU | static | open | 完整呈现人物内心的复杂波动与最终的释怀。 |

## Prompt templates

### 图像首帧

```text
CU of {subject} in {setting}, {initial_action}, showing {initial_emotion}. Cinematic lighting, shallow depth of field.
```

### 视频生成

```text
Transitions from {initial_emotion} to {final_emotion}. Starts with {initial_action}, then {mid_action}, finally {final_action}.
```

## QA checklist

- 情绪转变是否连贯自然
- 面部特征在表情变化中是否保持一致
- 手部动作有无明显崩坏

## Pitfalls

- 情绪指令跨度过大导致面具感或扭曲
- 手部复杂运动易引发AI生成穿模

## Likely tools

Midjourney, Kling / Runway Gen-3 — 先用Midjourney生成包含初始情绪和手部姿态的首帧图片，再导入视频大模型，配合描述动作渐变的提示词生成动态。 (confidence: high)

## Open questions

- 具体使用的视频模型版本
- 原片的真实配乐与音效设计


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
