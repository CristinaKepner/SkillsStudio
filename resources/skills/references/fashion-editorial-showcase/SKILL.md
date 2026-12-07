---
name: fashion-editorial-showcase
description: "适用于服装展示、虚拟模特或时尚混剪。通过全景、摇镜、半身和细节特写的组合，全方位立体呈现穿搭质感。"
---

# 多景别时尚穿搭大片

通过全景、摇镜和局部特写的景别组合，全方位立体展示人物穿搭的时尚混剪。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要展示整套服装搭配
- 制作虚拟模特大片
- 电商服装视频化

## Inputs

- 人物外貌 (Character description)
- 服装款式 (Outfit details)
- 核心配饰 (Accessories)
- 背景风格 (Background)

## Workflow

1. 组合提示词：融合人物、服装与配饰特征。
2. 生成关键帧：分别生成全身、半身、面部、手部特写的高清图像。
3. 视频化：对全身图应用摇镜运镜，特写图保持微动。
4. 剪辑：按远-近-特-远的景别逻辑拼接。

## Techniques

- **多景别穿插剪辑**：围绕同一穿搭，分别生成全景、半身、面部特写和配饰特写，在剪辑中交替使用，避免视觉疲劳。（见镜头 1, 3, 4, 5）
- **纵向摇镜展示**：生成一张全身或长画幅图像，在视频模型中输入“camera tilts up”指令，从脚部缓慢上摇至上半身。（见镜头 2）

## Structure of the reference

- Format: 3:4, 10.08 s, 6 shots — 中等节奏，约30剪辑/分钟
- Hook: 开场直接释出极具视觉冲击力的报纸印花裙全貌，定下高冷时尚基调。
- Beats: 全景引入 → 摇镜细节 → 半身展示 → 配饰特写 → 面部特写 → 全景收尾

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–0.9 | WS | slow push in | open | 展示整体穿搭与人物气质。 |
| 2 | 0.9–5.0 | CU | tilt up | cut | 动态展示服装下半身细节与腿部线条。 |
| 3 | 5.0–7.0 | MS | static | cut | 展示服装的上身穿着效果及动态垂坠感。 |
| 4 | 7.0–8.0 | CU | static | cut | 切分视觉，突出首饰与材质纹理。 |
| 5 | 8.0–8.9 | MCU | static | cut | 拉近观众距离，展现面部妆造与墨镜细节。 |
| 6 | 8.9–10.1 | WS | static | cut | 首尾呼应，完整收尾。 |

## Prompt templates

### 多景别图像生成

```text
{Shot_size}, beautiful woman, {Character_description}, wearing {Outfit_details}, {Accessories}, {Background}, fashion editorial photography, studio lighting, 8k
```

## QA checklist

- 各镜头间的人物特征与服装印花是否保持基本一致
- 是否包含了至少一个细节特写镜头
- 摇镜头是否平滑且聚焦于服装

## Pitfalls

- AI生成不同景别时容易导致服装细节（如印花字母）发生改变
- 手部特写易出现结构崩坏

## Likely tools

Midjourney v6, Kling / Runway Gen-3 — 先用 Midjourney 生成风格统一的多景别关键帧图像，再导入图生视频大模型进行动态化，最后在剪辑软件中组合。 (confidence: high)

## Open questions

- 具体的图生视频模型（Kling/Gen-3等均可实现）
- 原始配乐风格
- 是否使用ControlNet辅助保持服装印花的一致性


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
