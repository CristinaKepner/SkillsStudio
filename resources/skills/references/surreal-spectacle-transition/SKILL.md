---
name: surreal-spectacle-transition
description: "创建一个带有穿透式时空转场和满屏粒子飞射特效的超现实视觉奇观序列。适用于表现震撼时空交错或主角释放大招的史诗感场景。"
---

# 超现实仙侠科幻无缝转场

通过一致的向前运镜实现雪山到都市的时空转场，并用满屏飞剑形成视觉透视线营造奇观。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要制作震撼的视觉奇观
- 展现时空穿梭或大招释放
- 结合两种截然不同的场景风格

## Inputs

- 场景A描述 (如：雪山)
- 场景B描述 (如：现代都市)
- 特效元素 (如：飞剑)
- 主角描述

## Workflow

1. 生成场景A的航拍推进镜头，建立开阔视野。
2. 生成场景B的同机位、同方向推进镜头，保持构图动势一致以实现无缝转场。
3. 生成主角正面的中景镜头，配合强烈的特效元素向前发射动作。
4. 生成主角背影的全景镜头，主角站在场景A的高处俯视场景B，特效元素形成透视引导线指向中心。

## Techniques

- **穿透式动势转场**：保持前后两个镜头（如雪山、都市）具有完全一致的向前推进速度与居中构图，在剪辑时直接硬切，利用视觉惯性形成穿越时空的错觉。（见镜头 1, 2）
- **透视线引导奇观构图**：将满屏的飞行物体（如飞剑）按放射状排列，其运动轨迹与朝向形成强烈的透视线，指向画面中心的焦点（都市地标），结合背影构图提升史诗感。（见镜头 4）

## Structure of the reference

- Format: 16:9, 8.85 s, 4 shots — 中速，约27剪/分钟
- Hook: 冷峻的航拍雪山视角迅速向前推进，配合阴沉压抑的云层建立神秘宏大的开场。
- Beats: 场景建立 (雪山) → 无缝转场 (赛博都市) → 主体爆发 (人物引剑) → 奇观定格 (剑指都市)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 3.1–5.5 | WS | push in | open | 建立开阔神秘的环境，为后续转场提供动势。 |
| 2 | 5.5–7.2 | WS | push in | cut | 完成时空转换，利用一致的运镜掩盖硬切，引入科幻元素。 |
| 3 | 7.2–8.8 | MS | static | cut | 引入主体人物与动作高潮，交代特效（飞剑）的来源。 |
| 4 | 8.8–12.0 | WS | static | cut | 融合前三个镜头的元素（人物、雪山、都市、飞剑），打造终极视觉奇观定格。 |

## Prompt templates

### shot1_push_A

```text
Aerial shot, pushing forward over {Scene_A}, dramatic lighting, epic scale, cinematic, 8k
```

### shot2_push_B

```text
Aerial shot, pushing forward over {Scene_B}, glowing {Effect_Element} falling from the sky, surreal, dark cinematic, 8k
```

### shot3_subject_action

```text
Medium low angle shot, {Subject_Description} pointing forward, thousands of {Effect_Element} shooting forward from the background of {Scene_A}, high contrast, dramatic
```

### shot4_spectacle

```text
Wide shot, behind the {Subject_Description} standing on a peak of {Scene_A} looking down at {Scene_B}, thousands of {Effect_Element} forming a vortex pointing towards the center, majestic god rays, epic surreal composition
```

## QA checklist

- 前两个镜头是否有连贯一致的向前推进运镜？
- 场景A与场景B是否形成了反差但色调统一？
- 特效元素是否构成了指向画面中心的视觉引导线？

## Pitfalls

- 前后镜头推进速度不一致，导致转场出现强烈的断裂感。
- 两组场景的色调完全不匹配，破坏了整体超现实氛围的沉浸感。
- 画面元素过多导致构图杂乱，没有视觉焦点。

## Likely tools

Midjourney, Kling, Runway Gen-3 — Midjourney生成四张风格一致的高质量关键帧 -> 导入AI视频工具生成动态运镜（指定持续推进或特效发射方向） -> 剪辑软件拼接转场。 (confidence: high)

## Open questions

- 原视频使用的具体AI视频模型（如Kling或Runway），因为各家模型对复杂群体特效（如万剑齐发）的生成一致性和形变控制表现不同。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
