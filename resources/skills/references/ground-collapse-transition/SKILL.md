---
name: ground-collapse-transition
description: "生成一个角色由于地面意外塌陷而坠入新场景的视频段落，通过物理下坠动作实现场景的快速转换与情绪基调的逆转。"
---

# 地面意外塌陷转场

通过地面意外塌陷的物理下坠动作，将温馨的日常场景瞬间切换为惊险的地下探索场景。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要快速将主角引入地下城或隐藏密室时
- 想要打破平静日常，突然引入惊险剧情时
- 需要用物理转场连接上下两个截然不同的空间时

## Inputs

- 主角描述 (character_desc)
- 地表安全场景描述 (surface_scene_desc)
- 地下未知场景描述 (underground_scene_desc)
- 动画或视觉风格 (style)

## Workflow

1. 步骤 1：生成主角在地表场景中平静互动的起幅镜头，确立风格与安全感。
2. 步骤 2：生成地表破裂，主角惊恐下坠的动作镜头，强调失重感。
3. 步骤 3：生成主角在地下新场景落地的落幅镜头，并展示新环境的特征或冒险线索。
4. 步骤 4：检查三个镜头中角色的外观一致性，确保下坠的动作能够连贯衔接落地。

## Techniques

- **物理坠落转场**：设计一个具有脆弱地表（如冰面、木板、陷阱）的场景。先生成地表破裂、角色失重下坠的关键动作镜头，紧接一个角色在全新（通常光线较暗）场景落地的镜头。在剪辑时，利用角色下坠的视觉动线直接硬切，将两个截然不同的空间合理衔接。（见镜头 2, 3）
- **光影与色调突变调动情绪**：在同一段剧情中，有意识地设计两个场景的光影对立。前半段使用高亮度、暖色光来营造安全感；转场后立刻切换为低照度、冷色光，通过视觉上的反差瞬间将观众的情绪从放松拉入紧张。（见镜头 1, 3）

## Structure of the reference

- Format: 16:9, 6.89 s, 3 shots — 中等节奏，约 26 剪辑/分钟
- Hook: 女孩与白狼在雪地中温馨互动，建立安全且轻松的氛围。
- Beats: 温馨互动 → 意外塌陷 → 掉落新场景

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 3.4–6.7 | MS | static | open | 建立角色关系与初始的安全感，为后续的突变做铺垫。 |
| 2 | 6.7–8.4 | WS | static | cut | 触发转折事件，利用下坠的动势作为场景转换的连接点。 |
| 3 | 8.4–10.3 | WS | static | cut | 展示全新的地下环境，引入冒险元素（骷髅和地图），完成情绪与剧情的切换。 |

## Prompt templates

### shot-1-peaceful

```text
{style}, {character_desc} is peacefully interacting in {surface_scene_desc}, bright lighting, calm atmosphere, medium shot.
```

### shot-2-collapse

```text
{style}, the ground breaks, {character_desc} is falling down into a hole in {surface_scene_desc}, surprised and scared expression, arms raised, dynamic action, wide shot.
```

### shot-3-landing

```text
{style}, {character_desc} landing on the floor in {underground_scene_desc}, looking around, mysterious atmosphere, dim lighting, wide shot.
```

## QA checklist

- 主角的服装和特征在三个镜头中是否保持了基本一致？
- 镜头 2 中是否清晰地呈现了地面破裂和向下的坠落动作？
- 镜头 1 和镜头 3 的光影色调是否有足够的反差？

## Pitfalls

- 生成下坠动作时角色发生严重的形体扭曲。
- 下坠动作幅度过小，导致剪辑时像瞬间移动而不是物理掉落。
- 地下场景的风格偏离设定过远，导致前后不像同一个世界。

## Likely tools

Midjourney (生成角色和场景的关键帧), Runway Gen-2 或 Pika (图生视频，带有动作提示) — 首先使用 Midjourney 结合垫图或角色一致性功能，生成风格统一的三个关键帧（平稳、坠落、落地）。然后导入视频生成模型，通过 Prompt 控制坠落的物理动作。最后在剪辑软件中组合。 (confidence: medium)

## Open questions

- 具体使用了哪款图生视频模型（右下角的 AI generated 水印较泛化，无法精确定位平台）。
- 原作者是否使用了额外的 ControlNet 技巧来保持 2D 角色的高度一致性。
- 原视频没有音频，声音设计仅为推测。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
