---
name: hype-streamer-montage
description: "Generates a high-energy, simulated live-stream video featuring a hype-man host, floating picture-in-picture (PiP) showcases, and aggressive fake live-stream UI overlays to drive urgency. Trigger when the user wants a highly persuasive, aggressive sales video or a parody of hype-streamer culture."
---

# 高能DJ风直播促单视觉技法

通过夸张的主播动作、霓虹灯效、悬浮画中画和模拟直播间UI，营造极具感染力和促单氛围的短视频。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- Create a hype video selling a course with luxury cars flying around.
- Make a live stream parody where a DJ aggressively promotes my new app.
- I want a high-energy sales video with a fake live chat and 'buy now' text everywhere.

## Inputs

- Host persona (e.g., 'crypto bro', 'motivational speaker', 'streetwear DJ')
- Background style (e.g., 'neon cyberpunk', 'luxury penthouse')
- B-roll subjects for PiP (e.g., 'sports cars, rockets, stacks of money')
- Call-to-action text (e.g., 'BUY NOW', 'SUBSCRIBE')

## Workflow

1. Generate base images of the {Host persona} in the {Background style}, ensuring they have aggressive, energetic poses (e.g., shouting, pointing, standing up suddenly).
2. Convert these images to dynamic videos using an image-to-video model, prioritizing large motion and expressive facial animation.
3. Generate 3-5 short, looping B-roll clips based on {B-roll subjects for PiP}.
4. Composite the video: Place the B-roll clips as rounded picture-in-picture floating panels around the host, switching them rapidly (every 1-2 seconds).
5. For the final climax segment, composite a fake live-stream UI overlay (scrolling chat, flying hearts, gift animations) on top of the footage.
6. Overlay the {Call-to-action text} as bold, floating, and flashing 3D text graphics across the screen during the climax.

## Techniques

- **悬浮画中画蒙太奇 (Floating PiP Montage)**：1. 生成或拍摄一段主播持续高能讲话的基础视频。2. 准备多段能够刺激目标受众的B-roll素材（如豪车、美女、钞票等）。3. 在剪辑软件（如CapCut/剪映）中，将B-roll素材作为画中画层导入，缩小比例，添加圆角和轻微的发光/阴影效果。4. 将这些画中画错落有致地分布在主播周围的空白区域，并随音乐节奏快速硬切更换画中画的内容，保持主画面不切，从而在不打断主播情绪连贯性的前提下提供高密度的信息刺激。（见镜头 5, 6, 7, 8, 9）
- **伪造直播间高潮视效 (Fake Live-Stream Climax VFX)**：1. 在视频的高潮部分（如促单环节），让主体做出突破常规画幅的动作（如突然站起、凑近镜头）。2. 在后期中叠加一层预先制作好的、带有透明通道的“直播间UI”视频模板（包含疯狂滚动的弹幕、不断弹出的礼物特效、右上角的在线人数飙升）。3. 添加满屏随机浮动或闪烁的核心转化文案（如“下单”、“抢”），并配合舞台烟雾贴纸叠加，制造出一种“直播间已经抢疯了”的虚假但极具感染力的群体效应。（见镜头 10）

## Structure of the reference

- Format: 9:16, 14.9 s, 10 shots — 快节奏，充满视觉冲击力，镜头切换频繁且伴随大量特效叠加
- Hook: 戴墨镜金项链的主播在霓虹背景下做出夸张的肢体动作，瞬间确立狂热的高能基调。
- Beats: 高能开场 (High-energy intro) → 情绪铺垫 (Build-up) → 画中画高燃展示 (PiP showcase) → 极限促单 (Ultimate call-to-action)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–2.2 | MCU | static | open | 抓住观众眼球，建立人物夸张、社会摇的DJ人设。 |
| 2 | 2.2–3.0 | MCU | static | cut | 利用巨大的文字特效增强视觉冲击力，传递情绪价值。 |
| 3 | 3.0–4.0 | MCU | static | cut | 延续高能情绪，为后续的展示做铺垫。 |
| 4 | 4.0–5.1 | MCU | static | cut | 动作引导，预示即将放出“大招”或展示核心内容。 |
| 5 | 5.1–6.6 | MCU | static | cut | 引入画中画特效，开始密集展示能够刺激欲望的素材（香车美女）。 |
| 6 | 6.6–10.9 | MCU | static | cut | 通过快速切换的画中画和高能的喊麦，将情绪推向高潮。 |
| 7 | 10.9–11.5 | MCU | static | cut | 维持高昂的情绪密度和视觉丰富度。 |
| 8 | 11.5–12.6 | MCU | static | cut | 持续的视觉刺激，保持节奏紧凑。 |
| 9 | 12.6–13.1 | MCU | static | cut | 为最终的促单环节做最后的冲刺蓄力。 |
| 10 | 13.1–15.1 | MS | static | cut | 终极促单。利用肢体动作的爆发和模拟真实直播间的UI特效，制造极强的紧迫感和下单冲动。 |

## Prompt templates

### host_base_image

```text
A highly energetic {Host persona}, sitting in a chair, leaning forward aggressively, shouting into a microphone, exaggerated body language, {Background style} background with dynamic lighting, vibrant colors, hyper-realistic, 8k.
```

### host_climax_image

```text
A highly energetic {Host persona}, suddenly standing up, one foot on the chair, pointing directly at the camera, dominating pose, shouting aggressively, dense stage smoke, {Background style} background, dramatic lighting, highly detailed.
```

### b_roll_clip

```text
Dynamic cinematic shot of {B-roll subject}, fast motion, high contrast, vibrant colors, photorealistic.
```

## QA checklist

- Does the host display exaggerated, high-energy movements?
- Are there floating PiP panels displaying the B-roll subjects?
- Does the final segment include a fake live-stream UI overlay?
- Is the Call-to-action text prominently featured and flashing/floating at the end?

## Pitfalls

- Generating a host that is too static or lacks energy, ruining the hype vibe.
- Making the PiP panels too large, covering the host's face.
- Forgetting the fake UI overlay, which is crucial for the 'live urgency' effect.
- Using low-tempo music (if audio is added later); this format requires very fast, aggressive audio to work.

## Likely tools

Midjourney, Kling, Runway Gen-2, CapCut — 1. 使用Midjourney生成具有一致性特征的DJ主播图片以及背景。2. 将图片导入Kling或Runway Gen-2生成带大动作的口型视频。3. 分别生成画中画需要的B-roll视频。4. 在剪映/CapCut中进行复杂的后期合成，包括画中画排版、添加3D文字特效、叠加烟雾素材以及最后的直播间UI遮罩。 (confidence: high)

## Open questions

- 具体使用了哪个人像生成和视频生成模型（Midjourney+Runway/Kling是猜测）。
- 背景音乐和配音的具体内容，因为原视频静音，只能根据画面推测是强节奏的电音和喊麦。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
