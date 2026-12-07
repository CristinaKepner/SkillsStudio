---
name: prompt-reveal-before-after
description: "展示AI视频重绘或风格转换效果的结构。通过在原视频结尾叠加提示词控制面板，紧接重绘后的对比视频，直观体现AI的精准控制力与编辑逻辑。"
---

# AI视频局部重绘与材质替换展示

通过“原片+UI指令录屏+重绘后视频”的结构，直观展现AI对特定主体和环境的精准替换能力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 展示AI工具的局部重绘能力
- 对比视频的编辑前后效果
- 制作AI生视频工具的教程案例

## Inputs

- 基础动作视频
- 包含修改指令的UI界面图/录屏
- 重绘后的目标视频

## Workflow

1. 播放基础视频，完整展示一次核心动作。
2. 在基础视频末尾，淡入UI界面及提示词弹窗，遮挡部分画面，停留1.5-2秒。
3. 硬切至重绘后的视频，展示与前段相同时间线的新画面。
4. 可在新画面左上角添加简短的文字说明总结效果。

## Techniques

- **UI指令前置转场 (Prompt Reveal Transition)**：在原视频动作结束前，叠加深色半透明的UI输入框和提示词文本，停留1-2秒让观众阅读，然后硬切到应用了该提示词的生成结果。（见镜头 1, 2）
- **保持物理轨迹的局部重绘 (Motion-Consistent Inpainting)**：使用支持视频图生视频(V2V)或局部重绘的AI模型，固定原视频的动作轨迹（如ControlNet Depth/Canny），仅通过提示词改变指定主体的材质和背景环境。（见镜头 1, 2）

## Structure of the reference

- Format: 16:9, 12.25 s, 2 shots — 舒缓，展示性剪辑，约10剪/分钟
- Hook: 直接展示机械臂抓取吐司的流畅物理交互，建立动作预期。
- Beats: 原片展示 → UI指令揭示 → 重绘效果验证

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–7.0 | MS | static | open | 交代基础物理动作与环境，并用UI面板引出修改指令。 |
| 2 | 7.0–12.3 | MS | static | cut | 验证UI指令的执行结果，展示动作一致性与材质替换的精准度。 |

## Prompt templates

### UI Instruction

```text
修改@视频1，将{原主体}替换为{新主体图片/描述}；将抓取的物品替换为{新物品}；将原本的{原环境描述}，替换为{新环境描述}，背景有{环境细节}。
```

## QA checklist

- 前后视频的动作轨迹是否完全对齐连贯
- UI弹窗的文字停留时间是否足够阅读
- 替换后的主体材质光影是否融入新环境

## Pitfalls

- UI面板停留时间过短，观众无法看清修改意图
- 前后视频帧未对齐，导致动作产生跳跃感

## Likely tools

Seedance 2.5 — 获取基础视频 -> 导入Seedance 2.5输入图文指令进行视频重绘 -> 录制/制作UI弹窗素材 -> 在剪辑软件中拼合原片、UI弹窗与重绘视频 (confidence: high)

## Open questions

- 基础视频（原片）是三维软件渲染的、实拍的，还是另一轮AI生成的
- 局部重绘的具体遮罩方式（模型自动识别还是人工绘制Mask）


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
