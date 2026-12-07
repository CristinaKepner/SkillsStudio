---
name: progressive-reality-reveal
description: "生成从高保真渲染退回软件界面，再到现实物理展台的三段式递进视频。适用于展示设计过程或宣传创作工具。"
---

# 递进式虚实揭秘转场

通过将主体从最终渲染场景退回建模软件，再过渡到现实展台，实现虚实结合的产品展示。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 展示产品的3D创作过程
- 宣传设计工具或软件
- 表现从虚拟到现实的创意概念

## Inputs

- subject (主体对象)
- render_style (最终渲染风格)

## Workflow

1. 生成{render_style}环境下的{subject}图像。
2. 生成3D软件UI界面中{subject}素模状态的图像，保持视角一致。
3. 生成极简白色展台上{subject}素模的图像，保持视角一致。
4. 将三张图转为视频并按“渲染->软件->展台”顺序剪辑。

## Techniques

- **递进式现实揭秘 (Progressive Reality Reveal)**：1. 确定同一主体；2. 生成三种状态：最终渲染、软件界面、现实展台；3. 按“虚->实”顺序剪辑。（见镜头 1, 2, 3）
- **主体匹配剪辑 (Subject Match Cut)**：在图生视频或垫图生成时，保持主体（如跑车）在画面中的比例、位置和朝向基本一致，仅改变环境和材质。（见镜头 1, 2）

## Structure of the reference

- Format: 3:4, 6.17 s, 3 shots — 中速，约29剪辑/分钟
- Hook: 霓虹赛博朋克风的跑车飞驰瞬间抓住眼球。
- Beats: 高完成度渲染展示 → 退回创作工作区 → 现实物理展台揭秘

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 8.8–9.7 | MS | push in | open | 展示最终渲染效果，吸引注意力。 |
| 2 | 9.7–12.3 | MS | static | match cut | 揭示创作过程，打破第四面墙。 |
| 3 | 12.3–15.0 | MS | pull out | cut | 落地现实场景，引出产品或工具品牌。 |

## Prompt templates

### render_scene

```text
{subject} in {render_style} environment, cinematic lighting, highly detailed
```

### ui_scene

```text
3D software interface dark mode showing a clay model of {subject}, isometric angle, neutral studio light
```

### real_scene

```text
Clay model of {subject} on a white minimalist display pedestal in a bright modern art gallery, photorealistic
```

## QA checklist

- 三个画面中的主体轮廓和位置是否高度重合？
- 场景递进是否符合逻辑顺序？

## Pitfalls

- 主体在不同场景下形状畸变过大导致跳视。
- 软件界面的UI生成出乱码，需后期替换。

## Likely tools

Midjourney, Runway Gen-2 / Luma — Midjourney生成三张构图一致的图像 -> 图生视频工具添加微动效 -> 剪辑软件中拼接并叠加UI及图标。 (confidence: medium)

## Open questions

- 镜头2中的软件UI和镜头3中的App图标是直接AI生成的，还是后期在剪辑软件中贴图合成的（后者可能性更大）。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
