---
name: ui-to-3d-demo-transition
description: "创建一个从AI生成工具的UI界面无缝过渡到生成的3D产品演示动画的视频，用于直观展示AI工作流、产品结构和工具能力。"
---

# 工业产品3D装配AI工作流演示

通过UI界面动画无缝衔接至高质量3D白模视频，直观展示AI工具的“一键生成”能力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要展示AI生成过程
- 需要制作具有专业感的工业产品结构演示
- 推广AI工具的'一键生成'能力

## Inputs

- 产品参考图片
- 提示词文本
- 产品核心部件名称

## Workflow

1. 根据{产品参考图片}生成带有结构标注的3D白模演示视频。
2. 制作包含{产品参考图片}和{提示词文本}的UI输入框动效。
3. 将UI动画置于视频开头，在模拟点击'生成'后，转场切入3D演示视频。
4. 确保3D视频中包含指向对应{产品核心部件名称}的科技感指示线和文字。

## Techniques

- **UI与成片无缝转场展示法**：录制或制作AI工具的输入界面动效（含参考图和提示词），利用放大或淡入转场，无缝衔接至生成的3D视频画面，增强AI的神奇感。（见镜头 1）
- **白模与工程图纸背景结合**：在提示词中明确要求使用'白模（clay render）'和'深蓝色工程图纸背景'，并加入'UI指示线标注'，提升画面的工业感和专业度。（见镜头 1）

## Structure of the reference

- Format: 16:9, 11.17 s, 1 shots — 平缓，无剪辑点，依赖画面内UI动效和3D运镜
- Hook: 暗背景中弹出带有参考图和具体提示词的AI工具UI界面，直接建立教程与生成预期。
- Beats: UI界面展示与指令输入 → 指令执行无缝转场 → 3D装配动画及部件标注展示

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–11.2 | MS | static UI transitioning to 3D orbit | open | 完整呈现从“输入提示词/图片”到“获得专业3D渲染视频”的工作流。 |

## Prompt templates

### 3d-white-model-generation

```text
A 3D white clay render of {subject}, placed on a dark blue engineering blueprint background, slow cinematic orbit. Thin glowing UI lines pointing to parts with text annotations like '{parts}', photorealistic, industrial design, clean studio lighting.
```

## QA checklist

- UI界面上的指令是否清晰可读
- UI到视频的转场是否流畅合理
- 3D模型是否呈现纯粹的白模质感
- 背景和标注是否具有工业图纸风格

## Pitfalls

- UI界面停留时间过短，观众来不及阅读指令
- 3D模型背景过于杂乱或写实，削弱了工业设计图的专业感
- 转场过于生硬，缺乏联动感

## Likely tools

Seedance 2.5, After Effects, CapCut — 利用Seedance 2.5生成3D白模视频，在AE中制作UI弹窗动画和转场，最后在剪辑软件中合成并添加音效。 (confidence: high)

## Open questions

- UI界面是真实录屏还是后期AE合成的伪造动画
- 音频轨道的确切音效设计
- 生成过程中是否使用了特定的结构控制模型（如ControlNet）


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
