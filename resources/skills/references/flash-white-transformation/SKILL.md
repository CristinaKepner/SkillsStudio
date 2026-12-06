---
name: flash-white-transformation
description: "当用户需要表现角色变身、能量爆发或形态升级时触发。通过生成首尾带有强光过曝的两个连续镜头，并在后期拼接，实现无缝的主体形态与机位视角切换。"
---

# 过曝闪白无缝变身转场

通过主体发光导致的强烈过曝作为转场点，实现从普通形态到英雄形态的无缝切换与机位调度。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 角色变身
- 武器/机甲升级
- 魔法能量爆发转场

## Inputs

- 变身前的人物与动作
- 触发变身的能量源
- 变身后的人物形态与环境

## Workflow

1. 根据用户输入，构建变身前人物触碰能量源的场景提示词，加入结尾过曝指令。
2. 构建变身后的场景提示词，保持环境一致，替换主体，加入低仰角和强光消退指令。
3. 分别生成两段视频素材。
4. 指导用户或通过脚本，将两段视频的高光（全白）帧进行拼接对齐。
5. 可选择性添加闪白特效增强过渡的平滑度。

## Techniques

- **闪白无缝变身**：前一镜头结尾让光源亮度急剧增加至画面全白；后一镜头开头以全白画面起幅，光芒迅速消退显露新形态。在剪辑时硬切对齐高光帧。（见镜头 1, 2）
- **仰拍机位强化气场**：变身或升级后的镜头采用低视角仰拍，配合缓慢推镜头，使人物在视觉上显得更具压迫感与力量感。（见镜头 2）

## Structure of the reference

- Format: 16:9, 11.25 s, 2 shots — 缓慢，利用特效衔接长镜头
- Hook: 男孩伸手触碰散发幽蓝色光芒的神秘水晶。
- Beats: 触碰能量源 → 能量爆发致画面过曝 → 强光消退显露新形态 → 英雄姿态展示

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 4.0–8.8 | CU到MS | pull out | open | 积蓄能量，为形态转变提供合理逻辑与视觉遮挡层。 |
| 2 | 8.8–15.3 | WS到MCU | tilt up & push in | match cut | 揭示变身结果，通过低仰角强化英雄的高大力量感。 |

## Prompt templates

### pre_transform_shot

```text
{pre_transform_subject} touching a {energy_source} in {environment}. Cinematic lighting, the {energy_source} emits a blinding bright light that gradually explodes and engulfs the entire screen, completely overexposed.
```

### post_transform_shot

```text
Low angle shot, push in. {post_transform_subject} standing majestically in {environment}. Emerging from a fading blinding white light, cinematic, epic.
```

## QA checklist

- 镜头一结尾是否达到足够的全白高亮？
- 镜头二起幅是否也是由全白高亮渐隐？
- 两段视频的背景环境风格是否保持连贯？

## Pitfalls

- 前后镜头的光源方向不一致，导致光影穿帮。
- 过曝或闪白的时间过长，引发视觉疲劳。
- AI生成的过曝程度不够，未能完全遮挡主体，导致硬切痕迹明显。

## Likely tools

Midjourney, Runway Gen-2, CapCut — 生成首尾关键帧 -> 图生视频并附加强光过曝提示词 -> 剪辑软件中硬切拼接并叠加闪白过渡层。 (confidence: medium)

## Open questions

- 确切的视频生成模型。
- 强光过曝效果完全由AI生成还是依赖剪辑软件的后期特效叠加。
- 原始视频的音效配合细节。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
