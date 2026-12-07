---
name: standoff-ots-sequence
description: "创建一个3镜头对峙序列。先用正反打确立对立双方，再用过肩镜头(OTS)在同一空间内连接两者并展现冲突结果。适用于战斗、对决或解救场景。"
---

# 正反打与过肩镜头对峙解析

通过正反打镜头建立冲突，并用过肩视角连接双方完成动作闭环。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想做一个警察开枪击毙歹徒的视频
- 生成一个两人对峙然后其中一人倒下的场景
- 做一个经典的西部决斗正反打结合动作闭环

## Inputs

- protagonist (主角描述)
- antagonist (反派/目标描述)
- setting (环境与光影)
- resolution_action (结局动作，如倒下)

## Workflow

1. 调用生图工具生成Shot 1: {protagonist} 面向镜头瞄准的中景。
2. 调用生图工具生成Shot 2: {antagonist} 处于对立状态的中特写，环境为 {setting}。
3. 调用生图工具生成Shot 3: 过肩镜头，前景为 {protagonist} 背影，背景为 {antagonist}。
4. 将三张图分别转换为视频。Shot 3 附加文本提示词使其执行 {resolution_action}。
5. 按照 Shot 1 -> Shot 2 -> Shot 3 顺序生成最终视频序列。

## Techniques

- **过肩镜头建立空间联系 (OTS Spatial Connection)**：用两个独立的主体镜头（正反打）铺垫情绪后，在第三个镜头使用过肩视角（主角在前景，目标在背景），让原本割裂的两个元素在一个画面中产生互动与结果。（见镜头 1, 2, 3）

## Structure of the reference

- Format: 16:9, 10.08 s, 3 shots — 平稳且克制，约12剪辑/分钟
- Hook: 全副武装的特警举枪直视镜头，立刻确立高压紧张感。
- Beats: 确立主角威胁 (Establish protagonist) → 展示反派目标 (Show antagonist/threat) → 过肩视角收尾 (OTS spatial resolution)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.2 | MS | push in | open | 展示主角状态，建立对立情绪。 |
| 2 | 3.2–6.4 | MCU | push in | cut | 展示反派与危机场面，构成正反打。 |
| 3 | 6.4–10.1 | WS | static | cut | 将双方置于同一空间，完成冲突解决与叙事闭环。 |

## Prompt templates

### Shot 1 (Protagonist)

```text
Cinematic medium shot of {protagonist} aiming firmly towards the camera, {setting}, harsh daylight, realistic, 35mm lens --ar 16:9
```

### Shot 2 (Antagonist)

```text
Cinematic medium close-up of {antagonist} looking aggressively forward, {setting}, harsh daylight, realistic --ar 16:9
```

### Shot 3 (Over The Shoulder)

```text
Over the shoulder cinematic shot, the back of {protagonist} is in the blurred foreground, focusing on {antagonist} standing in the background distance, {setting}, daylight --ar 16:9
```

### Shot 3 Video Prompt

```text
The person in the background {resolution_action}, realistic physics.
```

## QA checklist

- 前两镜是否清晰建立了视线与敌对关系？
- 第三镜的空间关系和角色外观是否与前两镜一致？
- 结局动作是否在物理上合理且被清晰展示？

## Pitfalls

- 过肩镜头的前景太大遮挡了背景事件，或太小失去了视角压迫感。
- 三个镜头的灯光方向不一致导致空间感割裂。

## Likely tools

Midjourney (生成高质量角色与构图底图), Runway Gen-2 / Luma (图生视频及局部动作控制) — 先用 Midjourney 分别生成正打、反打和过肩三个关键帧图像，确保服装环境一致；导入视频模型让劫持者产生倒下动作；最后在剪辑软件中组接。 (confidence: medium)

## Open questions

- 完全没有音频，无法确定真实的音效工作流。
- 镜头3中人物倒地的动作有少数AI形变，无法确定是使用的笔刷控制还是纯Prompt引导。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
