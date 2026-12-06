---
name: eerie-apocalyptic-montage
description: "生成具有压迫感的末日惊悚片段，通过鱼眼畸变打破第四面墙，并利用正反打碎屏特效与反差反应制造心理恐怖。"
---

# 末日惊悚蒙太奇与破壁视听

通过夸张鱼眼破壁、诡异正反打与声画对位的灾难蒙太奇，构建极具压迫感的心理恐怖体验。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要制作惊悚悬疑类短片
- 表现反派压迫感或世界末日奇观
- 希望通过视听反差制造Jump Scare

## Inputs

- 反派形象设定
- 灾难元素设定
- 受害者反应

## Workflow

1. 生成反派带有鱼眼畸变的逼近镜头，作为情绪铺垫。
2. 生成受害者面对屏幕的背影，以及屏幕内反派的诡异特写。
3. 生成灾难大场面（如陨石、爆炸）和群体恐慌镜头。
4. 生成与灾难氛围不符的诡异面部特写（如微笑），用于蒙太奇穿插。
5. 剪辑中加入心跳节拍与碎裂特效声，完成高潮构建。

## Techniques

- **鱼眼畸变破壁**：使用带有 'fish-eye lens' 或 'extreme wide angle' 的提示词，让人物直视并逼近镜头，利用畸变放大面部特征以制造不安感。（见镜头 1, 2）
- **屏中屏惊吓互动**：先展示角色观看屏幕的背影或特写，再切入屏幕内部视角的诡异画面，最后加入屏幕碎裂的物理破坏效果（可能需后期合成）。（见镜头 3, 8）
- **情绪反差蒙太奇**：在宏大灾难或极度恐慌的镜头中，穿插一秒左右人物极其冷静或诡异微笑的特写，打破常规情绪反应预期。（见镜头 4, 5, 7）

## Structure of the reference

- Format: 2.39:1, 21.98 s, 8 shots — 快慢结合，约21.8次/分钟
- Hook: 夸张鱼眼特写下，反派直视镜头打破第四面墙，诡异微笑带来强烈压迫感。
- Beats: 铺垫（反派宣读规则） → 恐吓（屏幕交互与碎裂） → 高潮（末日降临与绝望倒计时） → 余韵（诡异反差反应）

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 25.3–29.2 | ECU | push in | open | 确立反派主导地位并打破第四面墙。 |
| 2 | 29.2–31.4 | MCU | static | cut | 强化反派的权力地位与压迫感。 |
| 3 | 160.0–168.0 | CU | pan | cut | 利用屏中屏制造强烈的跳跃惊吓（Jump Scare）。 |
| 4 | 255.1–256.5 | WS | handheld | cut | 展现灾难降临时的群体恐慌。 |
| 5 | 256.5–258.0 | WS | push in | cut | 呈现宏大的末日灾难奇观。 |
| 6 | 258.0–260.7 | CU | static | cut | 表达个体面对毁灭时的无力感。 |
| 7 | 260.7–262.2 | CU | push in | cut | 通过情绪反差制造心理恐怖。 |
| 8 | 262.2–263.0 | CU | static | cut | 回收伏笔，给出最后的定格惊吓。 |

## Prompt templates

### fisheye_villain

```text
Extreme close-up, fish-eye lens, {villain} leaning into the camera with a creepy smile, {background}, dramatic lighting.
```

### epic_disaster

```text
Back view of a person looking up at {disaster_element} filling the sky, widespread destruction, apocalyptic lighting.
```

### screen_shatter

```text
{villain} peering through a hole in a violently shattered glass screen, dark eerie aesthetic.
```

## QA checklist

- 反派特写是否产生了明显的广角畸变压迫感？
- 宏大灾难与人物微表情之间是否有明显的节奏反差？
- 碎屏效果的转场是否足够突兀以产生惊吓？

## Pitfalls

- 鱼眼提示词可能导致AI生成的人物五官彻底崩坏，需多次抽卡控制畸变程度。
- AI视频直出复杂的物理破碎（如玻璃碎裂）极不稳定，建议依赖后期特效素材覆盖。

## Likely tools

Midjourney v6, Runway Gen-2, CapCut — Midjourney生成高质感关键帧 -> 图生视频模型让人物微表情动起来 -> CapCut进行快速交叉剪辑并添加碎屏特效与重低音效。 (confidence: medium)

## Open questions

- Shot 3中的镜头运动与碎屏效果是原生视频模型生成，还是通过多段素材与AE后期抠像合成。
- 具体的音频设计细节，因为实际无声音频无法确证。


## 来源

逆向自一条AI 叙事短片。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
