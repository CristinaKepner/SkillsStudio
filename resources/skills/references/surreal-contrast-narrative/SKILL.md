---
name: surreal-contrast-narrative
description: "用于生成具有荒诞喜剧色彩的双角色对比视频。通过同框并置、同构图匹配剪辑和极端的动静动作对比，强化两个截然不同角色间的戏剧张力。"
---

# 跨时空反差喜剧叙事

通过原始人与未来机器人的同框并置与同机位匹配剪辑，营造强烈的荒诞感与幽默张力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要展现两个角色的巨大差异时
- 制作荒诞喜剧短片
- 构建跨时空或跨维度的视觉反差

## Inputs

- 角色A描述（情绪化/多动）
- 角色B描述（绝对冷静/静止）
- 共同场景
- 互动事件

## Workflow

1. 确定场景和两个特征反差极大的角色。
2. 生成同框铺垫镜头：角色A在进行某项费力活动，角色B在旁静观。
3. 生成匹配剪辑组：使用相同的场景提示词和机位参数，分别生成角色A激烈活动的单人镜头和角色B安静不动的单人镜头。
4. 生成高潮镜头：两人同框对抗，角色A面部扭曲发力，角色B轻松无表情制胜。
5. 在后期软件中硬切匹配剪辑组，完成视频。

## Techniques

- **同构图匹配剪辑 (Match Cut)**：在提示词中固定环境描述、景别和机位，仅替换画面主体角色。在后期剪辑时，将两个单人镜头直接硬切，利用背景的连贯性凸显角色的状态反差。（见镜头 2, 3）
- **极端动静对比表演**：为同框的两个角色设定截然相反的动作指令：一方极度情绪化且发力（挣扎、咆哮），另一方绝对静止无表情。通过图生视频工具的局部运动控制（如Motion Brush）分别控制两者幅度。（见镜头 4）
- **超现实元素并置**：将分属不同时代、画风迥异的角色放置在日常自然环境中，通过极端的材质差异（粗糙有机物 vs 光滑无机物）建立视觉奇观。（见镜头 1）

## Structure of the reference

- Format: 2.33:1, 23.83 s, 4 shots — 舒缓稳健，利用长镜头内部的动静对比和匹配剪辑制造节奏，约10 cuts/min。
- Hook: 原始人在海边专心堆沙船，极具未来感的银色机器人在旁安静旁观，超现实画面瞬间建立反差设定。
- Beats: 同框铺垫 → 情绪展现 → 匹配反差 → 互动对抗

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 37.9–44.0 | MS | static | open | 交代双角色截然不同的身份与荒诞的共存关系。 |
| 2 | 84.0–88.7 | MCU | static | cut | 展现原始人情绪化、野性的一面，为后续剪辑做铺垫。 |
| 3 | 88.7–93.7 | MCU | static | match cut | 通过硬切制造时间或主体的跳跃，对比野人的狂躁与机器人的禅定，产生喜剧效果。 |
| 4 | 156.0–164.0 | MS | static | cut | 将两者的力量与状态差异具象化为物理对抗，推向荒诞高潮。 |

## Prompt templates

### 同框铺垫

```text
Medium shot, {角色A} is intensely {互动事件} in {共同场景}, while {角色B} sits motionless in the background observing, high contrast, cinematic.
```

### 匹配剪辑-角色A

```text
Medium close up, eye level, {角色A} acts extremely agitated and throws arms down forcefully in {共同场景}, natural lighting.
```

### 匹配剪辑-角色B

```text
Medium close up, eye level, {角色B} sits perfectly still and calm in the exact same spot in {共同场景}, natural lighting.
```

### 互动高潮

```text
Medium shot, {角色A} and {角色B} are engaged in {互动事件} in {共同场景}. {角色A} has a strained, struggling expression, while {角色B} is completely effortless and still, easily winning.
```

## QA checklist

- 两名角色的材质、外观和动作状态是否形成了鲜明对比？
- 匹配剪辑的两个镜头，其背景环境、景别和光影是否高度一致？
- AI是否错误地将两者的视觉特征融合？

## Pitfalls

- AI概念污染：模型可能会给角色A加上角色B的元素（如给原始人穿金属装甲）。
- 匹配剪辑背景漂移：如果两次生成的背景细节差异过大，硬切时会产生严重的跳跃感。

## Likely tools

Midjourney v6, Higgsfield — 使用Midjourney生成具备一致性的双角色关键帧 -> 导入Higgsfield或其他AI视频工具进行图生视频，控制动静幅度 -> 剪辑软件中对齐匹配剪辑镜头并配音。 (confidence: medium)

## Open questions

- 具体的音频设计无法从静音文件验证，伪纪录片的旁白文案未知。
- 视频右上角带有Higgsfield标志，不确定是纯使用该平台生成还是作为参赛作品提交。


## 来源

逆向自一条AI 叙事短片。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
