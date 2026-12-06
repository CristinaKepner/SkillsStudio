---
name: lateral-tracking-wipe-transition
description: "生成一镜到底的横向平移镜头，人物保持匀速行走，利用前景墙壁或门框作为遮罩，实现不同时空或艺术风格间的无缝转场。"
---

# 人物多场景穿梭

通过横向平移长镜头与前景遮挡，实现人物在不同风格场景间的无缝穿梭。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要展示角色穿越多重宇宙或不同时代
- 想要在同一个长镜头中展示多种截然不同的视觉风格
- 表达‘旅程’或‘进化’的概念

## Inputs

- 主体描述
- 场景与风格列表
- 运动方向

## Workflow

1. 明确主体的核心特征和恒定的运动方向（如向右走）。
2. 为每个阶段的场景撰写视觉描述，强调色彩与光影的反差。
3. 在提示词中强制加入摄影机运动指令（lateral tracking shot）。
4. 在每个场景描述的末尾加入过渡元素（passing a dark vertical wall/doorframe）。
5. 确保各分段的景别和主体大小保持一致，以便拼接。

## Techniques

- **横移遮挡无缝转场**：保持镜头匀速横向平移，利用画面前景的垂直元素（如墙壁、门框、柱子）作为天然的Wipe（划像）遮罩，在遮挡物划过画面的瞬间切换背景与人物状态。（见镜头 1, 2, 3, 4）
- **跨风格主体一致性**：在切换场景时，即使画风突变（如真人变黏土），仍保持主体的运动速度、姿态轮廓和镜头景别完全一致，使视觉焦点不中断。（见镜头 2, 3）

## Structure of the reference

- Format: 16:9, 22.04 s, 4 shots — 平稳连贯，约11剪辑/分钟
- Hook: 展示多图参考UI界面，主角开始匀速横向行走，奠定一镜到底基调。
- Beats: 平稳起步 → 动作冲突 → 风格突变 → 反差收尾

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 3.2–7.1 | MS | pan right | open | 建立人物运动轨迹与镜头跟随规则。 |
| 2 | 7.1–11.5 | WS | pan right | wipe | 引入动作元素，打破单调，完成第一次场景过渡。 |
| 3 | 12.0–19.5 | WS | pan right | wipe | 实现强烈的跨媒介风格反差（真人到定格动画）。 |
| 4 | 25.7–32.0 | WS | pan right | wipe | 利用色彩与氛围的极致反差，强化空间穿梭的视觉冲击。 |

## Prompt templates

### scene_segment

```text
A continuous lateral tracking shot following {subject_description} walking steadily to the {direction}. The environment is {scene_description}. {lighting_and_style}. As they walk, they pass behind a dark foreground {vertical_element_like_wall}, initiating a transition.
```

## QA checklist

- 镜头是否保持匀速横向移动？
- 主体在不同场景中的位置和大小是否一致？
- 场景之间是否有明确的垂直前景遮挡物作为过渡？
- 不同场景间的视觉风格或色彩是否有足够反差？

## Pitfalls

- 人物行走速度忽快忽慢，导致拼接时动作跳跃。
- 景别在不同场景中发生变化，破坏了一镜到底的错觉。
- 缺乏深色的前景遮挡物，导致转场显得生硬或穿帮。

## Likely tools

Seedance 2.5, Midjourney (用于生成参考图) — 先生成不同风格的场景与人物参考图，利用支持多图参考和长视频生成的AI视频模型（如Seedance），输入分段提示词并强调“一镜到底、横向跟随”，最后在剪辑软件中微调对齐。 (confidence: high)

## Open questions

- 不确定具体的视频模型是否原生支持如此长的多场景无缝生成，还是通过后期剪辑将多段视频拼接而成。
- UI界面是真实的产品录屏还是后期合成的特效。


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
