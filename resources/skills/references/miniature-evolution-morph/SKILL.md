---
name: miniature-evolution-morph
description: "生成微缩黏土定格风格的演变史视频。通过一镜到底运镜与核心物品的无缝形变，将历史浓缩于桌面，适用于科普或产品迭代主题。"
---

# 货币演变微缩连续镜头

用桌面微缩黏土风格和无缝形变转场，一镜到底展现货币五千年的演变史。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 展示某事物的发展史
- 用定格动画风格科普演变过程
- 一镜到底展示物品升级

## Inputs

- 演变主题
- 关键历史节点物品清单
- 视觉风格 (默认：微缩黏土)

## Workflow

1. 根据{演变主题}设计一条连贯的视觉形变链条。
2. 为每个节点生成关键帧提示词，强调宏观摄影、浅景深与黏土材质。
3. 编写视频生成提示词，指示相机平滑运动与物品间的无缝形变。
4. 提示用户使用视频生成工具的首尾帧插值或后期叠化剪辑连接片段。

## Techniques

- **黏土微缩一镜到底形变**：使用图像到视频(I2V)模型，通过提示词控制，让画面中心的核心物品在运镜中发生平滑形变，保持背景的微缩景深感。（见镜头 1, 2, 3）
- **物理隐喻视觉化**：用具象的物理动作表达抽象概念。如将纸币与铜钱放在天平两端，用重力平衡视觉化“共识价值”。（见镜头 2）

## Structure of the reference

- Format: 16:9, 21 s, 3 shots — 缓慢平稳，长镜头感
- Hook: 原始人黏土小人以物易物，头顶弹出问号，引发对交易媒介的好奇。
- Beats: 以物易物铺垫 → 实物货币到纸币的形变转折 → 现代金融到数字支付的高潮

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 4.0–7.3 | MS | push in | open | 确立微缩世界观，展示交易的起源与最初的媒介。 |
| 2 | 7.3–18.0 | MCU | pan and push in | morph | 通过形变和天平的物理隐喻，视觉化金属货币到纸币（信用共识）的演进。 |
| 3 | 20.0–27.0 | WS | pull out | morph | 展现现代金融到未来数字支付的跨越，拉大景别作为全片视觉高潮。 |

## Prompt templates

### keyframe_generation

```text
Stop-motion claymation, miniature world on a wooden desk. {scene_description} featuring {key_object}. Warm ambient lighting, macro photography, shallow depth of field, highly detailed clay texture.
```

### video_transition

```text
Camera slowly {camera_move}. The {object_A} magically morphs into {object_B}. Maintain miniature claymation style and shallow depth of field.
```

## QA checklist

- 画面是否保持了极浅的微距景深？
- 材质是否具备真实的黏土与微缩模型物理质感？
- 物品间的形变过渡是否流畅且逻辑连贯？

## Pitfalls

- 景深丢失导致微缩感破灭。
- 形变跨度过大导致画面结构崩坏。
- 前后镜头色调和光影不统一。

## Likely tools

Midjourney (微缩黏土风格垫图), Runway Gen-2 / Kling (视频生成与形变过渡) — 先用Midjourney生成具有一致黏土风格与浅景深的关键帧，导入视频大模型生成镜头推移与形变过渡，最后在剪辑软件中通过叠化拼合成一镜到底。 (confidence: medium)

## Open questions

- 具体使用的视频模型版本（平滑形变可能依赖特定模型的首尾帧插值能力）
- 转场是否在剪辑软件中通过深度遮罩或蒙太奇手法进行了辅助处理
- 原视频的具体音频设计方案


## 来源

逆向自一条Seedance 示例视频（素材许可：CC BY 4.0 (AtlasCloudAI/awesome-seedance-2.5-prompts-skills)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
