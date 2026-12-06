---
name: dynamic-portrait-packaging
description: "将静态照片转化为带有高频视觉闪切、画中画转场和超大动态字幕的口播视频，通过极简暗调与强对比字效提升完播率。"
---

# 动态字效与闪切口播包装

通过暗调布光、高频微距闪切和强视觉冲击的动态大字效，将静态口播转化为高留存的视觉流。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要大幅提升口播视频的视觉吸引力
- 希望通过图文包装掩盖AI生成口播的单调感
- 制作具有强情绪渲染力的商业短视频

## Inputs

- 人物正面高清照片
- 口播音频或带时间戳的文案
- 核心关键词列表

## Workflow

1. 利用音频驱动照片生成基础口播视频，并进行主体抠像。
2. 替换为带有单侧光晕的极简暗背景。
3. 识别音频节奏点，插入<1秒的微距特写或环境B-roll进行闪切。
4. 在过渡段落应用画中画缩小转场，利用留白添加文本。
5. 为核心关键词叠加占据画面大比例的高饱和度（红/绿）粗体字幕。

## Techniques

- **动态超大对比字效**：在画面中心或人物胸前添加占据画面1/3以上的无衬线粗体字，关键数据或痛点使用红/绿等高饱和度对比色，随语音逐字弹出。（见镜头 1, 5）
- **极短视觉中断闪切**：在连续的口播画面中，突然插入时长小于1秒的微距特写（如钞票局部）或全景B-roll，迅速切回主画面。（见镜头 2, 3）
- **画中画空间重构**：将全屏的口播画面瞬间缩小至画面中央，背景变为纯白，利用四周的留白空间添加新的辅助文字。（见镜头 4）

## Structure of the reference

- Format: 9:16, 15.76 s, 5 shots — 快节奏，高频闪切与动态字效强同步
- Hook: 开场即降下金钱粒子特效，配合占据画面核心的绿色加粗大字直击痛点。
- Beats: 特效钩子 → 微距闪切 → 画中画空间转换 → 痛点铺垫与大字效

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.7 | MS | static | open | 建立悬念，利用特效和醒目文字抓住注意力。 |
| 2 | 3.7–4.4 | ECU | static | cut | 视觉中断，打破单一构图的疲劳感。 |
| 3 | 4.4–5.1 | WS | static | cut | 提供场景上下文，强化“努力工作”的视觉暗示。 |
| 4 | 5.1–8.7 | MS | static | cut | 利用空间缩放转场带来新奇感，并展示令人向往的愿景。 |
| 5 | 8.7–15.8 | MS | static | cut | 核心信息传递，通过超大字体强化论点。 |

## Prompt templates

### 核心口播人物

```text
Medium portrait shot, {subject_description}, looking directly at camera, solid dark background, cinematic lighting, sharp focus.
```

### 视觉中断微距

```text
Extreme close up, macro photography of {thematic_object}, highly detailed, 8k.
```

## QA checklist

- 字幕尺寸是否足够大且使用了高对比度颜色？
- 是否包含至少一次少于1秒的素材闪切？
- 背景是否保持了极简的暗调，没有喧宾夺主？

## Pitfalls

- 字幕颜色与背景融合，缺乏冲击力
- 闪切素材与口播主题脱节
- 口播动作幅度过大导致抠像边缘穿帮

## Likely tools

HeyGen或SadTalker (照片转口播), Midjourney (生成微距与B-roll素材), CapCut或After Effects (剪辑、粒子与字效) — 先用AI工具将人像照片驱动为口播视频并抠像，AI生成补充B-roll，最后在剪辑软件中合成暗背景、添加粒子特效与动态排版。 (confidence: high)

## Open questions

- 具体的音频驱动模型（HeyGen还是其他）
- 背景音乐的具体流派
- 金钱特效是AE粒子生成还是现成绿幕素材


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
