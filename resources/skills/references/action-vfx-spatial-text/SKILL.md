---
name: action-vfx-spatial-text
description: "基于动作触发AI场景变换（如日夜交替/去物），并结合UI缩放穿梭与3D透视字幕的高级后期包装技巧。适用于技术展示或高完播率教学短片。"
---

# 动态场景替换与3D空间字幕

通过动作驱动AI场景无缝变换，结合界面缩放与3D透视字幕，打造极具视觉冲击力的技术展示。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 展示AI修图/视频生成能力
- 制作需要强视觉钩子的干货教学
- 需要视觉引导以提升互动率的结尾

## Inputs

- 包含标志性动作的人物实拍视频
- 操作录屏素材
- 目标场景变换要求
- 各节点文案与CTA指令

## Workflow

1. 提取实拍关键动作帧，使用AI工具生成对应场景变换的视频片段。
2. 在动作发生点（如打响指处）对齐前后两段素材，实现无缝切轨。
3. 应用快速缩放（Zoom In）并配合运动模糊进入录屏画面。
4. 对收尾素材进行3D摄像机追踪，将文本层置于不同Z轴坐标系。
5. 在视频最后一秒对底层视频添加景深模糊，突出处于前端的交互引导词。

## Techniques

- **动作触发的AI场景重绘**：1. 拍摄含动作(如打响指)的连续实拍素材。2. 使用AI视频工具重绘特定帧后的背景(如转夜/擦除物体)并保持人物不变。3. 在动作发生点精准硬切两段素材。（见镜头 2）
- **空间透视3D字幕(CTA)**：1. 在AE中使用3D Camera Tracker反求实拍画面。2. 将文本图层转为3D层并分布在不同的Z轴深度。3. 视频末尾添加摄像机镜头模糊效果(Lens Blur)，仅让CTA文本保持清晰。（见镜头 4）
- **无限缩放界面转场**：1. 缩放放大实拍画面的一点。2. 将软件录屏素材的中心点对齐放大位置。3. 添加运动模糊(Motion Blur)并进行快速交叉溶解转场。（见镜头 3）

## Structure of the reference

- Format: 4:3, 20.67 s, 4 shots — 中等节奏，穿插快速特效转场
- Hook: 人物打响指瞬间，背景画面精准从白天无缝切换至夜晚。
- Beats: 动作触发特效 → 屏幕缩放穿梭 → 工作场景展示 → 3D字幕号召(CTA)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 4.5–6.5 | MCU | static | open | 建立场景背景，铺垫即将发生的视觉转折。 |
| 2 | 6.5–10.2 | MCU | static | match cut | 展示核心技术亮点，提供强视觉刺激。 |
| 3 | 10.2–17.5 | CU | push in | whip | 无缝转入幕后制作流程展示。 |
| 4 | 28.3–36.0 | MS | static | cut | 营造专注氛围并引导观众评论互动。 |

## Prompt templates

### Scene Transition

```text
Convert the video background from {current_state} to {target_state}, keep the subject {subject_action} completely unchanged.
```

### Object Removal

```text
Seamlessly remove {objects_to_remove} from the background while maintaining scene lighting consistency.
```

## QA checklist

- 动作转场是否精准卡在同一帧
- AI生成的替换背景是否存在明显闪动
- UI界面推入是否具备流畅的运动模糊
- 3D字幕是否牢牢锁定在空间坐标中而不滑动

## Pitfalls

- 实拍素材手持抖动过大导致AI重绘无法精准匹配主体边缘
- 3D空间字幕排版密集遮挡了人物主体动作
- 转场缺少环境音效和Swoosh音效配合，导致视觉突兀

## Likely tools

After Effects, Higgsfield/AI Video Gen, Claude — 实拍录制 -> AI工具处理视频局部重绘 -> 导入AE进行镜头拼接、UI缩放转场与3D字幕追踪包装。 (confidence: high)

## Open questions

- 原片是否对人物进行过精细的抠像遮罩辅助过场
- 使用的具体底层AI视频模型
- 确切的背景音乐风格与音效层次


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
