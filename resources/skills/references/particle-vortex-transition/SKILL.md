---
name: particle-vortex-transition
description: "创建动作触发的主体消散特效，并衔接俯视漩涡俯冲转场。适用于魔幻、超现实题材的视觉高潮或无缝场景切换。"
---

# 水天镜像与粒子漩涡转场

极简环境下的平滑推镜起手，由主体手势触发粒子化消散特效，最终以俯视漩涡俯冲完成超现实转场。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想做主角化作蝙蝠群飞散的特效
- 做一个炫酷的吸入黑洞转场

## Inputs

- 主体描述
- 环境描述
- 粒子元素 (如：乌鸦、落叶、花瓣)

## Workflow

1. 生成建立镜头：包含 {主体} 和 {环境} 的缓慢推镜全景。
2. 生成动作镜头：{主体} 的近景触发动作。
3. 生成特效镜头：{粒子元素} 从 {主体} 身上爆发散开。
4. 生成转场镜头：俯视视角下，{粒子元素} 形成漩涡，镜头俯冲进中心。

## Techniques

- **特写触发粒子特效**：使用特写镜头交代主体动作（如打响指），随后切回中景，通过视频生成模型的Prompt控制主体化为指定粒子（如鸟、蝴蝶、树叶）消散。（见镜头 2, 3）
- **俯冲漩涡无缝转场**：控制镜头从水平转为俯视拉升，令群体元素旋转形成漩涡。最后运镜强行推进漩涡的纯黑中心，为下个场景提供Alpha遮罩或黑场拼接点。（见镜头 4）

## Structure of the reference

- Format: 16:9, 14.92 s, 4 shots — 平稳，12剪/分钟
- Hook: 阴郁水天相接的完美倒影中，镜头向发光长裙的神秘女子缓慢推近。
- Beats: 环境建立 → 动作触发 → 粒子消散特效 → 俯冲漩涡转场

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–3.4 | WS | push in | open | 建立空灵的超现实场景和神秘氛围。 |
| 2 | 3.4–6.3 | CU | static | cut | 提供动作特写，作为后续特效爆发的视觉锚点和触发器。 |
| 3 | 6.3–7.3 | MS | static | cut | 展示核心粒子消散特效。 |
| 4 | 7.3–15.1 | MS | crane to push in | cut | 提供强烈视觉冲击力，利用黑暗中心完成无缝转场点。 |

## Prompt templates

### establishing_shot

```text
{主体} standing in {环境}, dark atmospheric lighting, wide shot, slow push in
```

### action_shot

```text
Close up of {主体}, performing a triggering hand gesture, looking at camera
```

### vfx_shot

```text
{粒子元素} bursting out from {主体}, flying around, surreal atmosphere
```

### transition_shot

```text
Camera moves to overhead top down view, {粒子元素} forming a massive dark spinning whirlpool, diving into the dark center hole
```

## QA checklist

- 粒子元素是否符合设定且动感明显
- 转场镜头的最终帧是否足够暗以方便剪辑

## Pitfalls

- AI视频模型可能难以理解复杂的俯视拉升再俯冲的连续运镜，可能需要借助轨迹控制工具。
- 粒子化特效容易糊成单纯的噪点，需要在Prompt中强调粒子的具体种类并提升画质权重。

## Likely tools

Midjourney, Seedance — Midjourney生成关键帧确定美术风格，导入Seedance通过图生视频结合运镜Prompt（如push in, pan up to top down, dive into）分段生成，最后在CapCut剪辑。 (confidence: high)

## Open questions

- 具体的提示词权重和轨迹控制笔刷的具体画法。
- 漩涡特效是否有通过AE进行后期的扭曲或遮罩合成加工。
- 视频全过程的实际声音设计方案。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
