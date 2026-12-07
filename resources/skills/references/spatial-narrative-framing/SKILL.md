---
name: spatial-narrative-framing
description: "生成包含纵深跟拍、画中画POV和前景遮挡的定格动画风格叙事序列，用于构建强烈的空间反差与史诗感。"
---

# AI叙事短片空间与视点调度

通过动态跟拍、画中画构图和前景遮挡，在定格动画风格中构建强烈的空间反差与史诗感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要具有强烈空间对比的电影感序列
- 制作定格动画风格的冒险场景
- 展示角色望向宏大事物的视点

## Inputs

- 主体描述
- 环境设定
- 渴望/关注的目标对象

## Workflow

1. 生成{主体}在{环境}中移动的侧向跟拍镜头，背景需有极深的透视。
2. 生成{主体}在狭窄空间内透过门缝或缝隙观察的压抑镜头。
3. 生成透过窗框看向明亮{环境}中{目标对象}的主观视点镜头。
4. 生成{环境}的极远景，画面极度前景处有与{目标对象}相关的巨大遮挡物。

## Techniques

- **动态跟拍与纵深透视**：摄像机平行于主体动作移动，同时在背景中放置极深的透视点（如长街道），以产生视差和空间规模感。（见镜头 1）
- **画中画与视点剪辑**：利用环境元素（门、窗）框住主体制造幽闭感，随后切入主体透过另一个画框（窗户）看到的明亮主观视点（POV），形成强烈反差。（见镜头 2, 3）
- **前景遮挡构建宏大感**：在极度靠近镜头的前景处放置巨大物体，与背景中微小的主体和广阔的风景形成对比，强调史诗般的比例。（见镜头 4）

## Structure of the reference

- Format: 16:9, 18.95 s, 4 shots — 舒缓沉浸，注重空间感建立，约12剪辑/分钟
- Hook: 男孩翻出老虎窗，镜头在屋顶平滑侧移，展现极具纵深感的欧洲小镇街道。
- Beats: 动作跟随与纵深 → 室内压抑与双重画框 → 主观视点与外界向往 → 宏大远景与起飞高潮

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 82.6–89.0 | MS | pan | open | 建立角色与危险环境的空间关系，利用街道纵深增强视觉张力。 |
| 2 | 181.6–186.6 | MCU | static | cut | 利用门框形成画中画，制造室内压抑感与偷窥悬疑感。 |
| 3 | 186.6–188.9 | WS | static | cut | 作为前一镜头的视线落点(POV)，突显对窗外自由的渴望。 |
| 4 | 406.0–411.1 | EWS | static | cut | 提供宏大史诗感，前景遮挡增强画面立体感和起飞气势。 |

## Prompt templates

### tracking_depth

```text
Stop-motion animation style. {主体} moving sideways across the foreground. Deep perspective of {环境} in the background. Cinematic lighting, tracking shot.
```

### frame_in_frame_pov

```text
Stop-motion animation style. View from inside a dark room looking out through a window frame. Outside, {目标对象} in a bright {环境}. High contrast.
```

### epic_foreground

```text
Stop-motion animation style. Extreme wide high angle shot of {环境}. In the extreme foreground, a massive part of {目标对象} blocks the view. Tiny {主体} in the distance. Epic scale, volumetric lighting.
```

## QA checklist

- 镜头1是否具有深远的背景透视？
- 室内镜头与POV镜头之间是否有明显的明暗对比？
- 最终镜头是否利用前景元素建立了宏大的比例感？

## Pitfalls

- AI视频的运镜可能会导致深远透视发生扭曲。
- 不同景别下角色外观可能不一致。
- 远景中的前景元素可能会与背景融合，失去立体感。

## Likely tools

Midjourney, Runway Gen-2, Luma Dream Machine — 图生视频。先用Midjourney生成高质量定格动画风格关键帧，再用视频模型配合运镜提示词生成动态，最后在剪辑软件中组接。 (confidence: medium)

## Open questions

- 确切的AI视频生成模型版本。
- 在AI风格化之前是否使用了3D软件进行基础的白模预演(Blocking)。
- 具体的音效设计和配乐细节。


## 来源

逆向自一条AI 叙事短片。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
