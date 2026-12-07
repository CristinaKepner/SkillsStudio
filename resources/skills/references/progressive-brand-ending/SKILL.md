---
name: progressive-brand-ending
description: "用于生成具有品牌辨识度和情绪升华的视频结尾。采用“喧闹环境广角-安静人物特写-宏大航拍渐黑出字”的固定结构。"
---

# 递进式黑场落版结尾

通过景别跳跃（广角环境-中景人像-远景航拍）与黑场文字渐变，完成情绪升华与品牌留存。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作城市宣传片结尾
- 品牌广告情绪落版
- 风光混剪收尾

## Inputs

- 核心场景/活动
- 人物特征
- 宏大景观/地标
- 品牌Slogan

## Workflow

1. 生成体现核心场景的热闹广角镜头。
2. 生成安静温情的人物中特写，背景虚化。
3. 生成暮色/夜景的宏大航拍镜头。
4. 组合镜头，在航拍段落叠加Slogan，并将视频图层淡出至纯黑，保留文字。

## Techniques

- **情绪递进景别组合**：按“大场面（热烈） -> 人物特写（安静） -> 超远景（宏大）”顺序剪辑，制造视觉呼吸感。（见镜头 1, 2, 3）
- **留白黑场落版**：在视频软件中，将最后一个航拍素材末尾不透明度打关键帧降至0（露出黑底），并将纯文本层时长延至视频黑场之后。（见镜头 3）

## Structure of the reference

- Format: 16:9, 7.5 s, 3 shots — 舒缓递进，每分钟约24剪
- Hook: 夜空绚烂的烟花与熙攘人群瞬间抓住视觉焦点。
- Beats: 喧闹市井 → 温情特写 → 宏大航拍 → 黑场落版

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 7.6–8.9 | WS | static | open | 建立热闹繁华的环境氛围。 |
| 2 | 8.9–10.0 | MCU | static | cut | 用具体人物特写拉近心理距离，注入温情。 |
| 3 | 10.0–15.1 | EWS | static | cut | 宏大收束，凸显城市品牌标语。 |

## Prompt templates

### 场景镜头

```text
Wide shot, bustling {core_scene}, large crowd, {dynamic_element}, warm lighting, cinematic.
```

### 人物镜头

```text
Medium close up, {character_features} in {setting}, blurred background, soft cinematic lighting.
```

### 航拍镜头

```text
Extreme wide aerial shot, {landscape_or_city} at dusk, glowing lights, cinematic sunset lighting, hyper-detailed.
```

## QA checklist

- 三个镜头的景别是否具备明显跳跃感？
- 结尾视频画面是否平滑淡出至全黑？
- 文字在黑场中是否绝对居中且清晰？

## Pitfalls

- 人物特写背景过于杂乱抢戏
- 航拍镜头运镜过快导致文字难以阅读
- 淡出黑场时间过短显得突兀

## Likely tools

Midjourney, Kling, CapCut — AI生图定视觉 -> 图生视频获取微动效 -> 剪辑软件拼接并制作黑场文字特效。 (confidence: high)

## Open questions

- 原视频是否使用了特定局部重绘控制烟花和水流
- 原配乐的确切节奏点


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
