---
name: motion-reference-staging
description: "设置极简背景、固定全景机位与清晰轮廓服饰，用于拍摄或生成毫无瑕疵的AI动作迁移参考源，确保后续骨骼追踪零误差。"
---

# 极简高质量AI动作迁移参考置景

通过极简的纯黑背景、固定的全景机位与修身服饰，最大程度降低背景干扰并完整保留肢体运动轨迹，为AI动作精准迁移提供完美的参考源。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要制作AI视频动作迁移的参考素材时
- 使用ControlNet、Viggle或Seedance提取真人复杂舞蹈动作时
- 拍摄用于绿幕抠像或骨骼绑定的高质底片时

## Inputs

- Subject Action (具体的动作或舞蹈类型)
- Subject Clothing (有助于展露关节的人物服装)
- Background Color (纯色背景选项)

## Workflow

1. 设定极简的拍摄背景（如纯黑背景墙与纯色地板），消除所有环境干扰因素。
2. 使用固定机位（Static Camera）和全景构图（Wide Shot/Full Body），为动作预留充足的画幅边缘缓冲空间。
3. 指定人物穿着贴身或能清晰显露关节与腰线的服装，坚决避免过于蓬松宽大的衣物遮挡肢体关键点。
4. 施加均匀柔和的演播室光照，确保人物与背景形成足够的对比度，边缘清晰无模糊过渡。
5. 生成或拍摄主体动作连贯、全程肢体未切出画面边缘的高质量参考视频。

## Techniques

- **动作参考级极简置景 (Reference-grade Minimalist Staging)**：使用纯黑幕布或吸光材质作为背景，搭配浅色的纯色地板。去除所有无关道具，利用高明暗反差确保人物轮廓极度清晰，从而极大降低AI提取骨骼或遮罩时的识别噪点。（见镜头 1）
- **防裁切固定全景机位 (Anti-cropping Static Wide Angle)**：将摄像机固定在三脚架上，使用全景（Wide Shot）构图，在画面四周预留出足够的负空间。让舞者在拍摄前测试最大动作幅度，确保手脚指尖在任何时候均不超出画幅边缘；机位需绝对静止，防止背景的相对运动干扰帧间追踪。（见镜头 1）
- **高辨识度动作着装 (High-recognition Activewear)**：为舞者选择贴合躯干的纯色服装（如本片中的露腰紧身短上衣），确保腰际线、肩膀和手臂线条清晰外露。下装可略带垂感以体现动作韵律，但不应过于宽大以至于完全遮挡腿部及膝盖的动作轨迹。（见镜头 1）

## Structure of the reference

- Format: 16:9, 11.5 s, 1 shots — 缓慢的单镜头长镜头 (0 cuts/min)
- Hook: 人物在纯黑的无垠背景中静立起势，画面极度干净，立刻将视觉焦点锁定在舞者本身。
- Beats: 静立起势 → 手臂与躯干的舒展预热 → 下肢配合与整体古典舞身韵流动

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–11.5 | WS | static | open | 提供没有任何背景干扰、肢体完整无残缺的动作轨迹，便于AI（如DWPose）提取最准确的骨骼和深度数据。 |

## Prompt templates

### ai-generated-clean-reference

```text
A full body wide shot of a person performing {Subject Action}, static camera. The person is wearing {Subject Clothing}, highly detailed, standing on a minimalist flat floor, pure {Background Color} background, soft evenly distributed studio lighting, sharp focus, clear limb silhouettes, tracking-ready video.
```

## QA checklist

- 背景是否足够纯净且没有多余的道具或渐变阴影？
- 人物在做最大幅度动作时，所有肢体末端是否均未离开画面？
- 画面是否绝对固定，没有多余的摇摄、推拉或镜头防抖带来的背景形变？
- 人物躯干、四肢的轮廓是否与背景分离良好且清晰可辨识？

## Pitfalls

- 机位过近，导致手臂伸展或跳跃时身体部位切出画面，使得AI动作追踪在切出瞬间发生断裂和扭曲。
- 背景过于杂乱或机位带有轻微抖动，严重干扰ControlNet对人物骨骼及深度的逐帧提取精度。
- 穿着极其宽松的长袍或裙摆，导致AI无法判断内部双腿和腰部的真实姿态，生成的目标角色动作崩坏。

## Likely tools

Standard Video Camera, Seedance, ControlNet (DWPose/OpenPose) — 实拍极简高质量舞蹈素材 -> 将此视频作为控制源（Control Video）导入 Seedance 或基于 AnimateDiff/SVD 的工作流中 -> 利用 DWPose 提取精准骨骼轨迹 -> 输入“敦煌造型、服饰、发饰”等目标提示词进行重绘渲染。 (confidence: high)

## Open questions

- 无法从视觉完全确认该视频是使用极佳设备的实拍原片，还是使用顶尖视频模型生成的极逼真参考素材。
- 无法听到实际的背景音乐与舞蹈节拍。
- 推文描述中提及的'敦煌造型服饰、发饰'是动作迁移后的最终效果，本视频段落仅展示了迁移前的原始控制动作本身。


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
