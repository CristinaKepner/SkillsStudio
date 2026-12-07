---
name: mixed-media-plush-integration
description: "融合写实人类世界与3D毛绒奇幻世界的视频技法。通过统一毛绒材质、实体化3D文字以及虚实角色的眼神与触碰交互，营造强烈的冷暖反差与治愈感。适用于品牌情感短片或治愈系视觉叙事。"
---

# 毛绒治愈风虚实结合短片

通过极致的超写实毛绒材质和打破次元壁的虚实交互，营造强烈的冷暖反差与治愈感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 想表达打破次元壁的治愈故事
- 需要展示特定材质（如毛绒、黏土）的微观细节
- 希望将文案以更有创意的方式融入画面

## Inputs

- 现实主体（如：疲惫的上班族）
- 奇幻角色（如：毛绒咖啡豆）
- 核心文案（如：休息一下）

## Workflow

1. 生成奇幻角色的微距毛绒质感关键帧，强调材质细节。
2. 将{核心文案}生成为具有相同材质的3D立体文字，并融入奇幻场景。
3. 生成{现实主体}在冷色调/压抑环境中的写实画面。
4. 生成{现实主体}与奇幻角色同框的画面，确保光影匹配，并包含视线交汇或指尖触碰的特写。
5. 使用图生视频工具为关键帧添加微动和运镜，最后剪辑并添加暖色光效。

## Techniques

- **超统一毛绒材质构建**：在图像生成提示词中全局使用 'needle felt texture', 'soft plush', 'fuzz' 等材质修饰词，并配合 'macro photography' 放大材质细节，确保角色、环境甚至特效都呈现一致的毛绒触感。（见镜头 1, 2, 3）
- **三维文本实体化融入**：将需要传达的核心文案（如“天气冷”）直接作为3D模型或利用AI生成带有特定材质（云朵/毛绒）的立体文字，结合大动态运镜使其作为物理实体降落或存在于场景中。（见镜头 4, 5）
- **低成本虚实同框交互**：分别生成“真实人物”和“3D卡通角色”的图像。在提示词中设定一致的环境光（如冷色调房间），通过局部重绘或精准的图生图控制，让人手/人眼与卡通角色产生视线交汇或物理触碰（如指尖点击）。（见镜头 8, 9, 10）

## Structure of the reference

- Format: 16:9, 17.73 s, 11 shots — 中等节奏，约37剪/分钟
- Hook: 特写镜头下，一个逼真的毛绒精灵正在缝制绿色毛毡布，瞬间建立极具触感的材质世界。
- Beats: 毛绒世界奇观 → 立体文字转场 → 极速穿梭过渡 → 现实苏醒 → 虚实角色互动

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 44.5–45.5 | ECU | static | open | 展示极致的毛绒材质细节，建立触感。 |
| 2 | 45.5–46.8 | WS | push in | cut | 展现奇幻毛绒世界的全貌与活力。 |
| 3 | 46.8–48.3 | MS | static | cut | 展示角色关系与童趣氛围。 |
| 4 | 48.3–49.3 | WS | speed ramp, push down | cut | 视觉奇观，将叙事文本实体化为画面元素。 |
| 5 | 49.3–52.0 | WS | tilt up | cut | 完成文字落地，承接高潮情绪。 |
| 6 | 56.0–58.6 | EWS | FPV, speed ramp | cut | 时空穿梭感，用于连接两个不同次元的世界。 |
| 7 | 58.6–61.1 | CU | static | cut | 建立现实世界的清冷基调与人物状态。 |
| 8 | 61.1–62.4 | MS | static | cut | 虚实同框，魔法入侵现实。 |
| 9 | 62.4–63.7 | ECU | static | cut | 拉近情感距离，强化角色间的羁绊。 |
| 10 | 63.7–64.7 | CU | static | cut | 直接的物理接触，打破次元壁。 |
| 11 | 64.7–66.2 | CU | static | cut | 具象化“温暖”的魔力，完成治愈主题。 |

## Prompt templates

### 毛绒角色特写

```text
Extreme close up, a cute {fantasy_character}, highly detailed needle felt texture, soft plush, macro photography, warm studio lighting.
```

### 虚实交互特写

```text
Close up, a realistic human hand gently touching a 3D plush {fantasy_character}, {environment_lighting}, sharp focus on the touch point, contrasting textures.
```

## QA checklist

- 奇幻元素的毛绒/毛毡材质是否清晰可见？
- 现实与奇幻角色同框时，环境光影是否统一？
- 是否有明确的物理或视线交互动作？

## Pitfalls

- 材质词使用不一致，导致部分画面失去毛绒感。
- 虚实同框时缺乏光影互动，导致角色像生硬的贴图。
- 视频生成时动作幅度过大，导致毛绒材质崩坏或变形。

## Likely tools

Midjourney v6, Runway Gen-3, Kling, CapCut — Midjourney 负责生成极高材质精度的关键帧（毛绒世界和现实人物） -> 局部重绘确保角色一致性 -> 视频模型（Runway/Kling）生成流畅运镜和微小动作 -> 后期软件合成光效与剪辑。 (confidence: high)

## Open questions

- 3D文字坠落的镜头是纯AI生成还是借助了CGI软件（如Blender）辅助。
- 虚实同框镜头是否使用了绿幕实拍素材与AI背景合成。
- 具体的音频设计细节（因无声无法确认）。


## 来源

逆向自一条赛事作品。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
