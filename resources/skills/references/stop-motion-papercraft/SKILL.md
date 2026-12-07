---
name: stop-motion-papercraft
description: "生成立体纸雕质感与定格动画抽帧风格的视频，适用于文化展示、节日庆典与童话叙事。"
---

# 国风定格纸雕动画

通过立体纸雕多图层纵深与定格动画抽帧感，结合实物光影呈现传统节日氛围。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作节日贺卡或庆典视频
- 展示手工艺或非遗文化
- 需要微缩定格质感的童话叙事

## Inputs

- Subject (核心人物或物体)
- Setting (场景与图层)
- Color_Palette (主色调)

## Workflow

1. 构思多层结构，设定前景框架与后景深度。
2. 使用文本生成纸雕材质底图，强调'paper thickness'与'studio lighting'。
3. 使用图生视频生成微动效，加入'stop-motion'参数降低丝滑度以保留顿挫感。
4. 对关键特写镜头叠加发光粒子特效以提升视觉张力。

## Techniques

- **多层立体纸雕构图**：通过框中框（如窗框）作为前景，将中景建筑和远景山水作为独立图层排列，配合摄像机缓慢推进，产生强烈的视差与纵深感。（见镜头 1）
- **定格抽帧质感模拟**：在图像或视频生成提示词中加入'stop-motion animation'，限制人物动作幅度，保留纸片关节的机械拼凑感，避免过度平滑。（见镜头 2, 3, 4）
- **静态材质与动态粒子反差**：在全纸质的静态材质场景中，于高潮段落引入发光粒子（火花）特效，通过动静结合产生视觉冲击。（见镜头 5）

## Structure of the reference

- Format: 16:9, 17.33 s, 5 shots — 舒缓平稳
- Hook: 镜头穿过红色镂空窗框，推入多层纸雕山水宫殿，瞬间建立立体书质感。
- Beats: 场景纵深引入 → 人物登场 → 道具互动 → 特效高潮特写

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.9 | WS | push in | open | 确立立体纸雕空间感与视觉基调。 |
| 2 | 3.9–5.9 | MCU | static | cut | 引入主角并展示定格动画质感。 |
| 3 | 5.9–9.8 | MS | static | cut | 展示叙事动作，增加画面元素的丰富度。 |
| 4 | 19.3–23.9 | MS | static | cut | 双人互动强化叙事与节日氛围。 |
| 5 | 23.9–26.8 | CU | static | cut | 利用特效制造视觉高潮与收尾。 |

## Prompt templates

### papercut_base_image

```text
Stop-motion 3D papercut art, {subject} in {setting}, {color_palette} color palette, multi-layered composition, frame-within-a-frame, paper thickness, physical shadows, studio miniature lighting, 8k, highly detailed --ar 16:9
```

## QA checklist

- 边缘是否有明显的纸张厚度与物理阴影？
- 运动是否呈现定格动画特有的轻微机械顿挫感？
- 构图是否具有明确的前、中、后多图层纵深？

## Pitfalls

- AI生成过度平滑，失去定格动画的顿挫感。
- 光影扁平化，导致画面像普通2D插画而非立体纸雕。
- 背景景深虚化过度，破坏了微缩模型的实物感。

## Likely tools

Midjourney (底图), Runway / Kling (图生视频), AE / CapCut (粒子特效合成) — AI生成多层纸雕风格底图 -> 视频模型进行微动效处理与运镜推拉 -> 后期软件叠加真实的火花粒子特效。 (confidence: medium)

## Open questions

- 具体的视频生成模型版本。
- 火花粒子特效是视频模型直接生成的偶然效果，还是后期软件独立添加合成的。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
