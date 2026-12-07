---
name: fourth-wall-break-illusion
description: "生成一个角色仿佛要冲出物理屏幕的跨次元互动视频。适用于需要制造视觉惊喜、打破第四面墙的场景。"
---

# 跨次元屏幕互动错觉

将“角色凑近镜头”的AI视频在实体屏幕上播放并实拍，制造打破第四面墙的视觉错觉。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 用户想要制作裸眼3D效果
- 需要角色与观众产生强烈互动
- 制作跨次元/画中画创意视频

## Inputs

- 角色描述
- 互动动作
- 播放设备

## Workflow

1. 根据{角色描述}和{互动动作}生成一段具有强烈Z轴向前运动的AI视频。
2. 将生成的视频置入一个带有{播放设备}边框的合成素材中，或指导用户实拍屏幕。
3. 添加环境音效与互动音效增强真实感。

## Techniques

- **画中画实拍法**：先生成一段角色向镜头大幅运动的AI视频，在电脑或手机屏幕上全屏播放，再用手机实拍该屏幕。（见镜头 1）
- **第四面墙突破运镜**：在AI视频生成时，提示词中强调角色向镜头靠近，制造强烈的Z轴纵深运动。（见镜头 1）

## Structure of the reference

- Format: 9:16, 8 s, 1 shots — 缓慢，0剪辑/分钟
- Hook: 实体电脑屏幕中的AI角色突然大幅度凑近镜头，产生冲出屏幕的错觉。
- Beats: 展示实体屏幕与画中画 → 屏幕内角色动作突变 → 角色逼近镜头打破次元壁

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–8.0 | MS变CU | 静态 (实拍镜头) | open | 建立画中画场景，通过角色的纵深运动制造跨次元惊喜。 |

## Prompt templates

### Z轴运动视频生成

```text
{character_description}, looking directly at the viewer, {interaction_action} extremely close to the camera lens, breaking the fourth wall, dynamic motion, cinematic lighting.
```

## QA checklist

- 视频中的角色是否有明显的向镜头靠近的运动？
- 最终画面是否包含了物理设备的边框或UI？

## Pitfalls

- AI生成的视频Z轴运动幅度不够，导致没有‘冲出屏幕’的错觉。
- 实拍屏幕时反光过强或摩尔纹严重影响观看。

## Likely tools

Seedance, Midjourney, Kling/Runway — 先用AI生成角色逼近镜头的视频 -> 在电脑软件中播放 -> 用手机实拍电脑屏幕。 (confidence: high)

## Open questions

- 原视频是否包含特定的互动音效。
- 屏幕UI是真实的软件界面还是后期合成的贴纸。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
