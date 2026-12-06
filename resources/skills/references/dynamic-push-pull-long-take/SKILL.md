---
name: dynamic-push-pull-long-take
description: "创建一个一镜到底的视频，包含镜头从人物中景推进至物品细节特写，再拉出至操作完成中景的连续运镜，用于展现精细动作与环境的互动。"
---

# 连续推拉长镜头交互

通过一镜到底的推近至特写再拉出的运镜，流畅展现机器人从准备到烹饪的连贯动作，增强真实感与沉浸感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想展示一个连贯的复杂动作
- 先看全貌再看细节然后再拉出来
- 一镜到底的推拉特写

## Inputs

- 主体描述 (Subject)
- 环境场景 (Environment)
- 微观特写对象 (Macro object)
- 初始动作 (Initial action)
- 结束动作 (Ending action)

## Workflow

1. 根据用户提供的主体和环境，设定起始的中景画面。
2. 规划运镜路径：中景(Medium Shot) -> 极微特写(Extreme Close-Up) -> 中景(Medium Shot)。
3. 将动作拆解：初始动作对应推进前，物品状态对应特写阶段，结束动作对应拉出后。
4. 组合成详细的视频生成提示词，强调'连续镜头'、'平滑推进'和'缓慢拉出'。

## Techniques

- **丝滑推拉长镜头 (Smooth Push-and-Pull Long Take)**：在视频生成提示词中明确指定“一镜到底”（continuous one-take）以及运镜轨迹：“镜头先推进至特写，再拉出至中景”（camera pushes in to extreme close-up, then pulls out to medium shot）。可结合视频模型的首尾帧控制功能，或使用多次延长（Extend）生成来确保镜头有足够时间完成复杂的空间穿梭。（见镜头 1）
- **反差感焦点转移**：在同一个镜头中，将画面的视觉中心从冷硬的科幻主体（如无脸机器人）转移到具有烟火气的日常微观细节（如滋滋作响的煎蛋），然后再拉回。通过提示词分别细致描写这两个阶段的核心物体材质，利用反差建立真实感。（见镜头 1）

## Structure of the reference

- Format: 16:9, 15.14 s, 1 shots — 极慢，一镜到底
- Hook: 极简风格的类人机器人站在明亮的厨房灶台前，平稳地拿起水壶，立刻建立起近未来科幻的日常感。
- Beats: 动作起手与场景交代 → 镜头推进至微观细节 → 镜头拉回与动作收尾

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 4.0–19.1 | MS 到 ECU 再到 MS | push in 然后 pull out | open | 利用无缝的推拉运镜，将宏观的机器人形态与微观的烹饪细节结合，展现模型处理复杂连续动作和机位变化的能力。 |

## Prompt templates

### continuous_push_pull_shot

```text
A continuous one-take cinematic shot. In a {Environment}, a {Subject} is {Initial action}. The camera smoothly pushes in from a medium shot to an extreme close-up of the {Macro object}, showing highly detailed textures. Then, the camera slowly pulls back out to a medium shot, revealing the {Subject} now {Ending action}. Photorealistic, smooth camera movement, shallow depth of field during the close-up.
```

## QA checklist

- 镜头是否为一镜到底没有剪辑切画？
- 是否成功推近到了微观细节特写？
- 镜头最后是否拉出并展示了主体新的动作状态？
- 主体在推拉前后是否保持外观一致没有发生严重形变？

## Pitfalls

- 模型可能在推进或拉出时发生主体形变或幻觉（AI变身）。
- 运镜速度过快导致画面模糊或观众晕眩。
- 单次生成的视频长度不足以容纳完整的推入和拉出过程，可能需要分段生成或使用Extend功能。

## Likely tools

Kling, Luma Dream Machine, Sora — 很可能是由一张高质量的中景图片作为起点（Midjourney或同类模型生成），导入到支持复杂运镜的视频大模型中。通过强大的文本提示词控制推拉运镜，或者使用了提供首中尾关键帧生成的技术。音效为后期在剪辑软件中匹配的ASMR高保真素材。 (confidence: medium)

## Open questions

- 不确定视频是一次性生成15秒以上的长镜头，还是通过多次Extend功能拼接而成。
- 未明确使用的具体底层视频生成模型（如Kling, Luma, 等）。
- 无法确定特写中打鸡蛋和油煎的具体动作细节是模型自然涌现还是通过视频引导(Video-to-Video)实现。


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
