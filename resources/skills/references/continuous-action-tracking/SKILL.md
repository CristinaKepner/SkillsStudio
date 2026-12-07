---
name: continuous-action-tracking
description: "生成并剪辑连贯的动作长镜头感序列。适用于跑酷、飞行、追逐等需要展现大跨度空间位移和持续动能的场景。"
---

# 仙侠御空飞行连续运镜与转场

通过一致的跟拍视角和动作顺接转场，营造出人物在宏大场景中连续飞行的视觉流畅感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 用户需要制作追逐戏
- 用户希望展现角色在宏大场景中的移动过程
- 需要多个镜头组合成一个连贯的动作

## Inputs

- 主体描述
- 场景环境
- 整体运动轨迹

## Workflow

1. 根据运动轨迹，设计3个不同视角但动作连贯的关键帧提示词。
2. 生成关键帧图像，确保主体特征和核心视觉元素（如发光特效）保持一致。
3. 使用视频生成工具，施加与动作方向一致的摄像机运动控制（如 Push in / Tilt up）。
4. 检查生成的视频片段，在动作势能最强处进行裁剪和拼接。

## Techniques

- **动作顺接转场 (Action Match Cut)**：在剪辑时，让前一个镜头的运动结束方向与后一个镜头的运动起始方向保持一致（本例中均为向上/向前），利用视觉惯性掩盖切点。（见镜头 1, 2, 3）
- **连续跟拍运镜 (Continuous Tracking)**：在视频生成时，为每个分镜设置相同的摄像机运动意图（如始终跟随主体并带有一定仰视），确保多个镜头拼接后形成仿佛一镜到底的错觉。（见镜头 1, 2, 3）
- **视觉锚点延续 (Visual Anchor Continuity)**：在不同镜头中保留标志性的视觉元素（如本例中人物脚下的蓝色发光特效），帮助观众在机位切换时迅速定位主体。（见镜头 1, 2, 3）

## Structure of the reference

- Format: 16:9, 7.5 s, 3 shots — 快节奏动作剪辑，约24剪/分钟
- Hook: 人物踏着发光剑气腾空跃向巨大瀑布，视觉奇观瞬间抓人眼球。
- Beats: 起势跃入 → 逆流拔高 → 飞越巅峰

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–2.9 | WS | push in, tilt up | open | 交代环境与人物运动方向，建立动作起点。 |
| 2 | 2.9–5.4 | WS | tilt up | match cut | 延续向上的运动势能，增加角色丰富画面。 |
| 3 | 5.4–7.5 | WS | pan right, tilt up | match cut | 完成完整的动作轨迹，展现跨越障碍的结果。 |

## Prompt templates

### 镜头1：起势跟随

```text
A {subject} {action_start} in {environment}, tracking from behind, low angle, cinematic lighting, high motion.
```

### 镜头2：中段机位变化

```text
A {subject} {action_mid} through {environment}, side tracking shot, dynamic angle, high speed.
```

## QA checklist

- 相邻镜头的摄像机运动方向是否顺畅衔接？
- 主体在画面切换瞬间的位置是否符合物理惯性？
- 关键的视觉特征（颜色、服装、特效）是否在多镜头中保持一致？

## Pitfalls

- 相邻镜头的运动速度差异过大，导致剪辑点产生明显的停顿感。
- AI生成视频时背景发生严重形变，破坏了空间的连贯性。

## Likely tools

Seedance, Midjourney (参考图生成) — 先生成不同机位的关键帧图像，随后导入 Seedance 进行图生视频，通过强烈的运动笔刷或运镜参数控制主体与镜头的相对运动，最后在剪辑软件中进行硬切顺接。 (confidence: high)

## Open questions

- 视频是否借助了外部参考视频（Video-to-Video）来保持动作如此稳定
- 具体的音频配乐方案


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
