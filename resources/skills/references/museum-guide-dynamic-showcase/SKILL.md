---
name: museum-guide-dynamic-showcase
description: "适用于文博展览或产品介绍。通过拉远运镜与焦点转移展现展品细节，引入讲解员，配合口型同步技术实现多语种自然播报。"
---

# 航海纪念馆多语言讲解

虚拟讲解员在博物馆场景中无缝切换多语言，配合平滑空间运镜展示展品细节与宏观意境。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要从微观细节过渡到全景
- 制作多语言虚拟讲解视频
- 增强产品展示的情感连结

## Inputs

- 微观细节描述
- 宏观场景描述
- 讲解员外观
- 多语言音频

## Workflow

1. 根据描述生成首尾关键帧图像
2. 使用视频生成大模型制作拉远与横移运镜
3. 合成目标语言的语音并运用唇形同步模型处理人物面部
4. 将处理后的视频片段拼合并添加字幕与氛围音

## Techniques

- **由微观拉远揭示全貌 (Pull-out reveal)**：使用图生视频模型的缩放运镜功能，以局部特写作为首帧，描述全景作为提示词，生成平滑后退的视觉效果。（见镜头 1）
- **隔物透视与焦点转移**：在提示词中强调“玻璃展柜反射”与“浅景深”，配合横移运镜（pan/truck），模拟电影摄影机的焦点切换。（见镜头 2）

## Structure of the reference

- Format: 16:9, 12.93 s, 2 shots — 舒缓，长镜头为主
- Hook: 特写发光的微缩船模，神秘且吸引眼球。
- Beats: 细节引入 → 宏观环境展示 → 文物特写平移 → 人物情感交融

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 5.0–12.3 | CU to WS | pull out | open | 完成从展品细节到宏大叙事空间的自然过渡。 |
| 2 | 29.5–35.1 | CU to MCU | pan right | cut | 建立历史文物与人物的深层情感连接。 |

## Prompt templates

### pull_out_reveal

```text
Pull out shot, from a close-up of {detail_object} to a wide shot of {guide_appearance} standing in {grand_environment}, cinematic lighting, 8k resolution.
```

### slider_focus_shift

```text
Slow truck right, close up of {foreground_items}, shifting focus to {guide_appearance} smiling behind a glass display cabinet, glass reflections, shallow depth of field.
```

## QA checklist

- 空间拉远是否平滑且背景无明显畸变？
- 焦点从前景到后景人物的转移是否自然？
- 人物口型与多语言音频是否准确同步？

## Pitfalls

- 拉远幅度过大导致人物脸部崩坏
- 玻璃反射生成出逻辑错误的残影
- 唇形同步削弱了人物原有的微表情

## Likely tools

Midjourney, Kling/Runway Gen-2, Seedance (或类似唇形同步) — 图像生成 -> 图生视频(控制拉远与平移) -> 生成多语言音频 -> 唇形同步合成 -> 剪辑加字幕 (confidence: high)

## Open questions

- 具体使用的视频生成大模型
- 口型同步工具处理侧脸或运动镜头时的稳定性
- 原声音频的具体音色与语调


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
