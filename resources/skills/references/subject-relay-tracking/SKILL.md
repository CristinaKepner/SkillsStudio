---
name: subject-relay-tracking
description: "创建一个长镜头，通过引入速度更快的第二主体从后方入画超越第一主体，并顺势改变镜头运动方向（如从后退转为跟随），适用于宏大战场与速度感表达。"
---

# 冰雪巨兽与飞龙冲锋运镜

利用群兽冲锋与飞龙掠过的动态交替，配合复合运镜强化空间纵深与大场面气势。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要表现大场面速度感
- 单镜头展示多维兵种配合
- 需要极具视觉冲击力的3D空间穿梭感

## Inputs

- 环境场景
- 慢速第一主体
- 快速第二主体

## Workflow

1. 定义场景与光影基调。
2. 生成第一主体迎面运动的画面基底。
3. 用提示词或运动笔刷引导第二主体从镜头后方冲出。
4. 设置镜头先拉远后推进的复合运动参数。

## Techniques

- **多主体空间接力运镜**：1. 设定第一主体迎面运动，镜头后退。2. 引入速度更快的第二主体从镜头后方入画超越。3. 镜头顺势改变方向，变为跟随第二主体前进。（见镜头 1）

## Structure of the reference

- Format: 16:9, 5.2 s, 1 shots — 长镜头，无剪辑
- Hook: 压迫感十足的重甲巨兽群在冰面上迎面狂奔。
- Beats: 群兽迎面冲锋 → 飞龙越过头顶入画 → 镜头跟随飞龙远去

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 9.9–15.1 | WS | pull out to push in | open | 建立史诗感与速度感，展现多主体复杂的空间运动。 |

## Prompt templates

### 主体接力生成提示词

```text
Cinematic shot in {environment}. A group of {slow_subject} charging forward, camera pulling back. Suddenly, a {fast_subject} flies overhead from behind the camera, overtaking them. Camera follows the {fast_subject} into the distance. {lighting} lighting, dynamic motion blur.
```

## QA checklist

- 第一主体是否有迎面压迫感？
- 第二主体入画是否平滑且具速度感？
- 镜头方向切换是否自然？

## Pitfalls

- AI可能无法完美理解两次方向相反的运镜导致画面扭曲。
- 第二主体突然出现易导致画面结构崩坏或产生残影。

## Likely tools

Midjourney, Seedance — Midjourney生成冰雪巨兽起步图，导入Seedance使用复杂文本提示词或轨迹控制生成视频，包含运镜反转。 (confidence: medium)

## Open questions

- 是否通过单次Prompt直接生成，还是使用了关键帧插值。
- Seedance具体的运镜控制参数（Pan/Zoom幅度）。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
