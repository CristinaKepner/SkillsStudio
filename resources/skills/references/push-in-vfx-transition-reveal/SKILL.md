---
name: push-in-vfx-transition-reveal
description: "通过镜头推至产品特写，切入抽象特效隧道穿梭，随后拉出展现新场景。适用于强调沉浸感与场景转换的现代产品广告。"
---

# 特写推轨与特效穿梭转场

通过镜头推进至产品特写，无缝衔接抽象光效穿梭，再拉出展现新场景，实现空间与情绪的转换。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作动感时尚的产品广告
- 需要连接两个截然不同或跨度较大的场景时
- 展现产品带来的沉浸式体验

## Inputs

- product_description
- scene_1
- scene_2
- vfx_theme

## Workflow

1. Step 1: 生成场景一视频，主体在 {scene_1} 使用 {product_description}，镜头急速推进至极近特写 (rapid push in)。
2. Step 2: 生成穿梭转场视频，视觉主题为 {vfx_theme}，画面呈隧道状快速向前穿梭 (fast forward tunnel)。
3. Step 3: 生成场景二视频，主体在 {scene_2} 中，镜头从局部拉出展现全景 (pull back to reveal)。
4. Step 4: 将三段素材拼接，确保视觉动势与音乐节拍匹配。

## Techniques

- **推拉结合与特效穿梭 (Push-Pull VFX Transition)**：1. 拍摄或生成场景一，镜头向前推进至产品极近特写。2. 生成一段向前的隧道穿梭特效。3. 生成场景二，镜头向后拉出展现环境。4. 将三者拼接，保持视觉动势（向前->向前->向后）的流畅衔接。（见镜头 1, 2, 3）

## Structure of the reference

- Format: 16:9, 8.4 s, 3 shots — 节奏明快，约21剪辑/分钟
- Hook: 人物戴上耳机，镜头快速推进至极近特写，迅速抓取注意力。
- Beats: 产品佩戴与推镜头沉浸 → 特效隧道视觉穿梭 → 拉镜头展现全新活力场景

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 2.4–5.8 | MCU | push in | open | 展示产品佩戴效果，通过推镜头引导观众进入角色的内心世界。 |
| 2 | 5.8–6.8 | WS | fast forward push | cut | 作为视觉桥梁，具象化音乐带来的沉浸感与空间跨越。 |
| 3 | 6.8–10.8 | WS | pull out | cut | 带出新场景与氛围，展现产品带来的活力与情绪感染力。 |

## Prompt templates

### scene_1_push_in

```text
A stylish subject in {scene_1}, using {product_description}. Cinematic lighting. Camera pushes in rapidly to an extreme close-up of the product.
```

### vfx_tunnel

```text
Abstract visual effect. Fast forward movement through a glowing digital tunnel made of {vfx_theme}, high speed, motion blur.
```

### scene_2_pull_out

```text
A vibrant {scene_2} setting. Camera pulls back to reveal a subject wearing {product_description}, moving happily. Commercial ad style.
```

## QA checklist

- 场景一的推进是否足够靠近产品？
- 中间的特效是否具有强烈的隧道穿梭感？
- 场景二是否通过拉出动作成功交代了新环境？

## Pitfalls

- 推拉镜头速度过慢，导致视觉张力不足。
- 特效段落的色调与前后场景脱节过大，显得生硬。

## Likely tools

Midjourney, Runway Gen-2, CapCut — 先用图生图生成关键帧，再用视频大模型配合运镜提示词（Push in / Pull out）生成动态，最后在剪辑软件中组合并卡点。 (confidence: medium)

## Open questions

- 原始音频的具体节奏与音效设计。
- 具体的视频生成模型版本及运镜控制参数。


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
