---
name: animated-doodle-talking-head
description: "为基础口播视频添加手绘涂鸦动效。当讲解结构化观点或提及具体事物时，通过在画面上叠加白色手绘线条、边框或简笔画，将抽象概念具象化，提升视频视觉表现力。"
---

# 实景口播结合手绘涂鸦动效

在实景风格的口播视频中叠加手绘线条和涂鸦动效，将抽象观点具象化，大幅提升视觉趣味和记忆点。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 罗列干货要点时
- 描述抽象情绪或概念时
- 需要利用画面中现有道具制造幽默感时

## Inputs

- 口播视频素材
- 对应关键台词的时间轴提示
- 涂鸦设计意向（如：文字框、波纹、实物拟人）

## Workflow

1. 定位视频中涉及关键要点或夸张表达的时间段。
2. 根据{涂鸦意向}，设计纯白色、边缘粗糙的手绘风格图形。
3. 将图形叠加在视频上，并添加高频微小的位移/形变效果，模拟定格动画的抖动感。
4. 若涉及实物互动，需跟踪实物位置，使手绘线条与实物（如将物品作为头部画出身体）准确咬合。
5. 检查动效出现时机是否与音频重音或人物手势完全匹配。

## Techniques

- **手绘涂鸦动效包装**：1. 在后期软件中提取视频关键帧。2. 根据人物台词内容，使用白色画笔工具绘制粗糙的线条、外框或手写文字。3. 为涂鸦添加2-3帧的轻微形变或使用“湍流位移”效果，使其产生定格动画般的抖动感。4. 根据人物手势或视线设置涂鸦的出现时机。（见镜头 1, 2, 3, 5）
- **实物锚点虚实结合**：1. 拍摄时让人物手持具有特征的道具（如苹果）。2. 后期将该道具作为视觉中心，在其周围绘制涂鸦（如画上身体将其拟人化）。3. 配合跳剪，瞬间展示这一幽默画面。（见镜头 4, 5, 6）
- **情绪化波动线条**：在人物表达具有“力量”、“扩散”等抽象情感的词汇时，以人物为中心，向外逐层绘制并扩展同心波纹线条，将无形的语气具象为视觉冲击。（见镜头 3）

## Structure of the reference

- Format: 9:16, 14.67 s, 6 shots — 中等节奏，约24剪次/分钟
- Hook: 人物仰卧在草地上直视镜头讲话，画面中心随即浮现手绘结构图，打破常规构图。
- Beats: 场景设定与引言 → 涂鸦罗列结构化观点 → 视觉高潮：涂鸦特效发散 → 实物结合涂鸦的趣味演绎

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 16.4–19.7 | MCU | static | open | 引入结构化概念。 |
| 2 | 19.7–23.4 | MCU | static | cut | 具象化展示四个核心观点。 |
| 3 | 32.4–35.5 | WS | static | cut | 用视觉特效强调“影响力”或“发散”的抽象感受。 |
| 4 | 35.5–36.8 | WS | static | cut | 为下一个视觉梗做动作铺垫。 |
| 5 | 36.8–37.3 | MCU | static | cut | 利用实物结合涂鸦制造幽默的隐喻（将苹果拟人化）。 |
| 6 | 37.3–39.7 | WS | static | cut | 结束特殊视觉展示，回归常规口播状态。 |

## Prompt templates

### doodle_generation_concept

```text
Create a rough, jittery, white hand-drawn style animation of {shape_or_text}. The animation should feel like a stop-motion sketch over live-action, expressing the concept of {concept}.
```

### base_video_prompt

```text
{shot_size} of {subject} in {setting}, looking directly at the camera and talking expressively with hand gestures. {lighting} lighting, realistic cinematic texture.
```

## QA checklist

- 涂鸦线条是否为明显的纯白色且带有手绘粗糙感？
- 涂鸦是否具备定格动画般的抖动特效，而非平滑移动？
- 涂鸦特效的出现是否与讲者的台词或手势精准卡点？
- 画面主体是否被涂鸦过度遮挡？

## Pitfalls

- 涂鸦元素过于复杂精细，失去手绘的拙劣感与真实感。
- 动画过度平滑（如直接使用缓动关键帧），破坏了涂鸦应有的定格跳跃感。
- 在无信息量的过渡句中滥用涂鸦，导致视觉疲劳。

## Likely tools

Midjourney (基础图像), Runway Gen-2 或 Kling (图生视频), HeyGen 或 Hedra (可能的音频驱动口播) — 生成人物基础视频 -> 剪辑软件（如 Premiere/CapCut）进行粗剪与跳剪 -> 导入 After Effects 或使用专门涂鸦插件逐帧绘制抖动白线特效 -> 添加自动字幕。 (confidence: medium)

## Open questions

- 视频是纯AI生成还是真人拍摄后处理，尤其是口播口型的准确度。
- 实际音频的内容、语调以及是否有背景音乐支持节奏。


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
