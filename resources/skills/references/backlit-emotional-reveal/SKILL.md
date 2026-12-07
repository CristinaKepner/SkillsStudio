---
name: backlit-emotional-reveal
description: "创建一个极具戏剧性的出场序列：通过物理遮挡物（如帷幕）的拉开和强逆光揭示群像，随后紧接一组快速的人物落泪/感动特写，最后以黑场标题收尾。适用于预告片高潮或感人故事的结尾。"
---

# 逆光帷幕揭示与情感特写快切

通过帷幕拉开结合强逆光塑造戏剧性出场，随后用密集的人物落泪特写正反打推高情绪，最终黑场落幅引出片名。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我要做一个感人的预告片结尾
- 帮我生成一个戏剧性的人物集体出场
- 如何表现一群人被深深打动的时刻

## Inputs

- 主角群的描述（如：三位宇航员、一群年轻舞者）
- 场景设定（必须是暗调环境，如：舞台、太空舱）
- 结尾出现的片名文字

## Workflow

1. 生成遮挡物打开的起幅长镜头，配合强逆光和 {场景设定} 展现 {主角群} 的轮廓，随后相机推进看清面部。
2. 为 {主角群} 中的每个成员分别生成面部大特写镜头，统一使用暖色逆光和背景光斑，人物表情设定为感动、流泪或含泪微笑。
3. 生成一个居中人物的开口说话镜头，背后设置极强的聚光灯造成光晕。
4. 生成一张黑底白字的 {片名文字} 图像。
5. 将生成的素材按以下节奏剪辑：长镜头揭示(5秒) -> 特写1(0.6秒) -> 特写2(0.6秒) -> 特写3(0.6秒) -> 说话镜头(2秒) -> 片名(1.5秒)。

## Techniques

- **逆光帷幕揭示 (Backlit Curtain Reveal)**：使用深色的幕布填满画面作为起幅，幕布从中央向两侧拉开，同时在幕布正后方放置强光源。这样人物在显露的最初阶段会呈现剪影，随后摄像机向前推进，人物脸部细节才逐渐清晰。这种手法极大地增强了出场的史诗感和期待感。（见镜头 1）
- **情绪特写快切连击 (Emotional CU Montage)**：在群像建立后，迅速（每0.6秒左右）切入每个角色的面部大特写。要求所有特写保持一致的光影风格（暖色轮廓光+虚化背景），且人物都要表现出极致的情感（眼含热泪、流泪、强颜欢笑）。这种视觉排比能在极短时间内将观众的代入感推向高潮。（见镜头 2, 3, 4）

## Structure of the reference

- Format: 16:9, 10.73 s, 6 shots — 前缓后急，在高潮情绪点处进行快速剪辑（约33切/分钟）
- Hook: 黑色帷幕向两侧缓缓拉开，强烈的逆光从缝隙中刺出，带来极强的视觉期待。
- Beats: 帷幕揭示 → 群像出场 → 情感特写连击 → 单人高潮独白 → 黑场片名

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 4.4–9.4 | MCU | push in | open | 营造史诗感与神秘感，戏剧性地引出主角群。 |
| 2 | 9.4–10.0 | CU | static | cut | 展示角色被深深打动的反应，开启情感高潮。 |
| 3 | 10.0–10.6 | CU | static | cut | 延续并加深悲伤或感动的情绪。 |
| 4 | 10.6–11.2 | CU | static | cut | 完成三人情感反应的排比，将情绪推至顶点。 |
| 5 | 11.2–13.7 | MCU | static | cut | 全片的总结性陈述或情感爆发点。 |
| 6 | 13.7–15.1 | WS | static | cut | 干净利落的结尾，揭示片名。 |

## Prompt templates

### Reveal Shot

```text
A dark barrier slowly opening to reveal {主角群} standing in the center of a {场景设定}. Strong cinematic backlight shining directly from behind them, initially creating a silhouette effect, then revealing their faces as the camera pushes in. Warm glowing lights in the background. High contrast, epic dramatic atmosphere.
```

### Emotional CU

```text
Extreme close up of {主角群中某个角色的描述}'s face, looking directly at the camera, highly emotional, glossy eyes with a single tear falling. Cinematic lighting, strong rim light on hair, out of focus lights in the background. Photorealistic, 85mm lens.
```

### Climax Statement

```text
Medium close up of {主角群中居中角色的描述}, speaking to the camera. A very strong bright spotlight directly behind the head creating a lens flare and bright halo effect. Dramatic cinematic lighting in a {场景设定}.
```

## QA checklist

- 第一个镜头是否具有物理遮挡物打开和强烈的逆光效果？
- 特写镜头的人物情绪是否到位（含泪/落泪）？
- 所有镜头是否保持了一致的光影风格（高对比逆光+背景散景）？
- 剪辑节奏是否在特写处明显加快？

## Pitfalls

- 特写镜头的光源方向与全景不匹配（如特写变成了平淡的顺光）。
- AI 生成帷幕拉开动画时发生严重形变，破坏了真实感（建议多抽卡或使用运动笔刷精确控制）。
- 特写镜头剪得太长，导致高潮部分情绪拖沓，丧失了排比的冲击力。

## Likely tools

Midjourney (生成基础图像以保证灯光和人物质感的一致性), Runway Gen-2 或 Pika (图生视频，控制幕布拉开和人物微表情) — 先用 Midjourney 生成具备统一舞台逆光风格的全景图和单人特写图。利用 AI 视频工具的局部运动笔刷（Motion Brush）控制幕布拉开，并通过提示词生成流泪和说话的动态。最后在 CapCut 等剪辑软件中进行快节奏拼接并添加结尾黑场文字。 (confidence: medium)

## Open questions

- 由于缺少音频，无法确定特写快切时是否有配合的重音音效或特定的音乐节拍踩点。
- 无法确定生成帷幕拉开效果所使用的具体 AI 视频模型，处理这种复杂的物理遮挡和光影变化的难度较大。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
