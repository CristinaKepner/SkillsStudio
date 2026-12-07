---
name: action-tracking-speed-ramp
description: "用于生成角色入场并与巨大目标交战的单镜头场面，利用跟随运镜和后期变速增强视觉冲击力。"
---

# 单镜头跟随与升降格动作生成

通过单镜头连续运镜与后期动作变速，展现极具冲击力的人兽对抗场景。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作战斗一镜到底
- 展现角色与巨兽对抗
- 强化动作打击感

## Inputs

- 角色描述
- 场景描述
- 敌对目标描述
- 武器与攻击方式

## Workflow

1. 生成一张角色背向镜头的宽画幅起始帧。
2. 编写按时间顺序描述的提示词：角色动作 -> 镜头运动 -> 敌对目标反击。
3. 生成视频，确保镜头保持跟踪。
4. 导入剪辑软件，在主角攻击瞬间加速，在敌方大招爆发时减速。

## Techniques

- **跟随运镜与巨兽展现一镜到底**：1. 准备角色背侧面起始帧。2. 在视频生成工具中输入序列化动作提示词（跑动->挥击->怪物攻击）。3. 设置向前推进与轻微环绕的运镜控制。4. 导出后剪辑软件中进行时间重映射（Time Remapping），动作发力时加速，特效爆发时减速。（见镜头 1）

## Structure of the reference

- Format: 16:9, 9.53 s, 1 shots — 极慢剪辑，一镜到底
- Hook: 镜头尾随女战士冲入宏伟教堂，瞬间切入战斗状态。
- Beats: 角色入场 → 战术动作与变速 → 巨兽现身吐息

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–9.5 | WS到MS再到CU | 跟随、环绕结合推近 | open | 一镜到底展现连贯战斗交互，利用运镜与特效增强压迫感。 |

## Prompt templates

### 连贯动作生成

```text
A {character} running into a {setting} holding a {weapon}. Tracking shot from behind. The character swings the {weapon} dynamically. Suddenly, a huge {enemy} appears and attacks with {attack_fx} towards the camera. Cinematic epic action sequence.
```

## QA checklist

- 镜头是否稳定跟随主角
- 敌对目标的攻击是否填满画面
- 变速节奏是否契合动作发力点

## Pitfalls

- AI一镜到底易在后半段形变，需适当缩短提示词跨度或分段生成。
- 变速时若原视频帧率不足，慢动作会卡顿，需开启光流补帧。

## Likely tools

Midjourney, Kling或Luma, CapCut — Midjourney生成垫图 -> 视频模型配合长提示词生成连贯动作 -> 剪辑软件应用光流法变速。 (confidence: medium)

## Open questions

- 升降格效果是AI原生生成还是后期处理无法确切判定，通常后期处理更易控。
- 具体的视频模型型号。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
