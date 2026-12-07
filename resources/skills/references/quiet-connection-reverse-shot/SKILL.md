---
name: quiet-connection-reverse-shot
description: "生成一组强调静谧氛围的双人正反打镜头。先用慢推镜头展现主体A的安静状态，再切换至反打展现主体B的注视或陪伴。"
---

# 青春校园静谧正反打

通过浅景深的慢推镜头与正反打剪辑，快速建立安静浪漫的校园氛围与人物关系。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要表现两人之间的默契或陪伴
- 建立安静浪漫的场景氛围
- 无台词的双人对坐场景

## Inputs

- Subject A (被注视者)
- Subject B (注视者)
- Setting (场景)
- Atmosphere (氛围)

## Workflow

1. 生成镜头A：设定 {Subject A} 在 {Setting} 中的静态动作，使用慢推镜头和浅景深刻画细节。
2. 生成镜头B：设定 {Subject B} 在同一场景的对应位置，视线指向A的方向，保持光照方向的物理逻辑。
3. 检查两个镜头的景深、色调与光线（特别是逆光）是否匹配。

## Techniques

- **情绪化慢推镜头**：使用特写或中特写配合浅景深，镜头以缓慢速度向安静的主体推进，强制观众聚焦于人物细节与情绪。（见镜头 1）
- **无台词空间正反打**：双人场景中，先展示一方的持续状态，随后硬切至另一方视角的反打镜头，利用视线方向在无对话的情况下建立空间位置连结。（见镜头 1, 2）

## Structure of the reference

- Format: 9:16, 8 s, 2 shots — 舒缓，约 15 剪辑/分钟
- Hook: 阳光洒在图书馆熟睡的女孩侧脸上，极具青春气息与宁静感。
- Beats: 主体情绪铺垫 → 反打揭示人物关系

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–5.0 | MCU | push in | open | 建立场景氛围，刻画主体的安静状态，吸引观众沉浸。 |
| 2 | 5.0–8.0 | MCU | static | cut | 通过正反打交代空间关系，暗示两人之间的互动。 |

## Prompt templates

### Shot 1 (Subject A Setup)

```text
A cinematic close-up shot of {Subject A} quietly doing an activity in {Setting}. The camera slowly pushes in. {Atmosphere} lighting, warm tones, shallow depth of field.
```

### Shot 2 (Subject B Reverse)

```text
A medium close-up reverse shot of {Subject B} in the same {Setting}, doing an activity and gently looking up towards the camera. {Atmosphere} lighting, matching backlight, shallow depth of field.
```

## QA checklist

- 镜头A是否有平滑的缓慢推近效果？
- 镜头B的空间位置和视线是否与镜头A构成正反打逻辑？
- 两者的光影基调与景深效果是否统一？

## Pitfalls

- 两人视线方向不匹配导致空间感断裂。
- 背景光照方向相反破坏了同一场景的错觉。
- 镜头推进速度过快打破静谧氛围。

## Likely tools

Seedance — 文本生视频，利用起止帧控制或摄像机运镜提示词，随后在剪辑软件中完成正反打拼接。 (confidence: high)

## Open questions

- 真实的音频设计无法确认。
- 是否使用图生视频来保持两人及场景一致性无法确知。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
