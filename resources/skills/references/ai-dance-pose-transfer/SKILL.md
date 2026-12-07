---
name: ai-dance-pose-transfer
description: "将静态人物图像转换为流畅的舞蹈视频。适用于用户想要让原创角色或虚拟偶像跳舞的场景。"
---

# Seedance 虚拟偶像舞蹈生成

通过 Seedance 平台将静态人物图像转化为流畅的韩舞风格视频。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想让这个角色跳舞
- 生成一段女团舞视频
- 图片转舞蹈

## Inputs

- 一张清晰的人物正面全身/半身图
- 指定的舞蹈风格或参考视频

## Workflow

1. 分析人物图像的清晰度和背景。
2. 调用姿态迁移视频模型（如Seedance）。
3. 将目标舞蹈动作映射到输入图像上。
4. 输出生成的舞蹈视频。

## Techniques

- **AI 舞蹈动作迁移**：1. 准备一张高质量的人物全身或半身站立图。2. 在 Seedance 等支持姿态控制的AI视频工具中导入图片。3. 选择目标舞蹈模板。4. 生成视频。（见镜头 1）

## Structure of the reference

- Format: 3:4, 10.07 s, 1 shots — 无剪辑，单镜头一镜到底，0 cuts/min
- Hook: 逼真的人物模型配合动感的起手舞蹈动作迅速抓住眼球。
- Beats: 起势 → 舞蹈展示 → 比心收尾

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–10.1 | MS | static | open | 完整展示人物形象与流畅的舞蹈动作。 |

## Prompt templates

### 人物底图生成

```text
Full body shot of {subject_description}, standing straight, facing camera, wearing {clothing}, {background_setting}, studio lighting, photorealistic, 8k.
```

## QA checklist

- 人物面部是否保持一致
- 肢体动作是否流畅无严重扭曲
- 背景是否稳定无闪烁

## Pitfalls

- 输入图像人物被遮挡导致生成残缺
- 衣物过于复杂导致动作生成时穿模
- 背景太杂乱影响骨骼识别

## Likely tools

Seedance, Stable Diffusion — Text-to-Image 生成人物底图 -> Seedance 导入底图并应用舞蹈模板 -> 导出视频。 (confidence: high)

## Open questions

- 具体的参考舞蹈源视频
- 是否经过了后期的面部修复(ADetailer)
- 搭配的精确背景音乐


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
