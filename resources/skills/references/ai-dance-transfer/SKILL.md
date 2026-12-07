---
name: ai-dance-transfer
description: "基于单张人物图片和动作模板生成连续舞蹈视频。适用于当用户想要让静态照片中的人物跳舞、或制作泛娱乐舞蹈短视频时。"
---

# 单图AI舞蹈生成

利用AI工具将单张静态人物图像转化为连贯流畅的舞蹈动态视频。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 帮我把这张照片里的人变成跳舞视频
- 用这个人物图生成一段舞蹈
- 让照片动起来跳舞

## Inputs

- 人物正面清晰大图
- 舞蹈动作参考模板或视频

## Workflow

1. 接收用户上传的人物图片，检查肢体是否完整无严重遮挡。
2. 提取模板视频中的骨骼动作序列（Pose sequence）。
3. 运用图生视频模型（整合Pose ControlNet）将图片特征映射至动作序列上渲染。
4. 输出视频并提示用户可自行配乐。

## Techniques

- **单图转动作视频 (Pose Transfer)**：1. 准备一张正脸、肢体清晰的高清全身/半身图。2. 选择目标动作模板或参考视频。3. 使用 Seedance/Viggle 等具备姿态控制的图生视频工具，将原图外观与模板动作结合。4. 导出成片。（见镜头 1）

## Structure of the reference

- Format: 9:16, 10.07 s, 1 shots — 一镜到底，无剪辑
- Hook: 高颜值人物主体与逼真的静态起势吸引注意力。
- Beats: 静态起势 (0-1s) → 展开舞蹈动作 (1-8s) → 动作收尾与定格 (8-10s)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–10.1 | MS | static | open | 完整展示AI生成舞蹈的肢体连贯性和面部一致性。 |

## Prompt templates

### 人物动作重绘描述

```text
A photorealistic video of {subject_appearance}, performing a dance routine in {setting}, wearing {clothing}, smooth motion, anatomically correct, highly detailed.
```

## QA checklist

- 面部特征是否在运动中保持稳定
- 手部和四肢交叠时是否发生严重扭曲或多指
- 背景元素是否发生强烈的闪烁或形变

## Pitfalls

- 原图人物服装过于宽松或复杂，导致肢体绑定错误
- 动作模板过快，导致运动模糊和掉帧
- 手部频繁遮挡面部导致五官生成崩坏

## Likely tools

Seedance, Viggle, AnimateDiff — 利用 Seedance 应用内的预设舞蹈模板，上传单张人物图片，AI在云端提取图片特征并结合预设的骨骼动画序列（OpenPose）渲染出连贯动作帧。 (confidence: high)

## Open questions

- 原视频的具体BGM配乐
- Seedance底层使用的确切基座模型（是基于SDXL还是自研DiT模型）


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
