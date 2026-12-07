---
name: fpv-extreme-speed-flight
description: "生成极速 FPV（第一人称视角）穿越机运镜视频。通过模拟高速俯冲、贴地巡航、穿透狭窄缝隙以及空间豁然开朗的巨大落差，制造强烈的速度感与视觉刺激。当用户要求“FPV运镜”、“穿越机视角”、“极速俯冲”、“一镜到底跑酷跟随”或“穿梭狭小空间”时调用。"
---

### 概述
提取极速穿梭、巨物落差与广角透视变形，构建强沉浸感的高速飞行体验。无需区分科幻或自然地貌，重点在于通过广角畸变、边缘运动模糊和空间体积突变（高到低、窄到宽）来营造速度感。

### 何时使用
- 用户要求穿越机（FPV）视角的极速飞行。
- 需要表现从高空到贴地，或从狭窄缝隙到开阔全景的强烈空间反差。
- 主观视角（POV）的极限运动、驾驶、骑乘展示。
- 跑酷或灾难逃生中的一镜到底跟随运镜。

### 输入参数
- **起点 (Start)**: 高海拔或开阔场景（如悬崖、摩天大楼顶部）。
- **路径/穿缝 (Pathway/Gap)**: 贴地路径或极窄空间（如峡谷裂缝、走廊、树冠丛）。
- **终点 (End)**: 豁然开朗的全景或最终落点（如大海、广阔平原、移动载具）。
- **前景 (Foreground)**: 可选，POV视角下的双手、载具把手或主角背影。

### 工作流
1. **规划空间序列**：明确高到低（Dive）或宽到窄再到宽（Gap Shooting）的轨迹走向。
2. **构建前景（针对POV）**：在画面下方居中放置相对静止的双手或控制物，通过风吹发丝/衣角补充速度细节。
3. **长镜头分段（针对跑酷跟拍）**：将机位按时间拆解，如“高空俯冲逼近 -> 贴身第三人称跟随 -> 低位落地”，使用“一镜到底”约束。
4. **组装提示词**：确保包含核心修饰语：`FPV drone footage`, `extreme speed`, `ultra-wide angle`, `dynamic motion blur`。
5. **生成与验收**：输入视频模型（如 Kling, Runway Gen-3, Seedance）。若速度感不足，建议利用首尾帧制造强纵深落差。

### 提示词模板

#### 1. FPV地貌俯冲与穿缝 (Dive & Gap)
```text
FPV drone footage, ultra-wide angle. Starting by diving down {start_high_point}, flying extremely fast and low along {ground_path}, narrowly shooting through a tight {narrow_gap}, and suddenly emerging into a vast view of {wide_open_end}, dynamic motion blur, extreme speed.
```

#### 2. 沉浸式主观驾驶 (POV Immersive Flight)
```text
FPV, first-person view, hands holding {vehicle_prop} in the lower frame, moving fast forward through {environment}, {lighting}, dynamic motion blur, extreme speed, wind blowing edge details.
```

#### 3. 连续空间穿梭 (Continuous Spatial Flythrough)
```text
FPV drone shot, continuous flying through {start_scene}, entering the {interior_scene}, and exiting to reveal {end_scene}, {lighting}, ultra-wide angle lens, continuous smooth motion.
```

#### 4. 跑酷一镜到底 (Parkour Long-take)
```text
Continuous FPV tracking shot, no cuts: diving from the sky towards {subject} at {high_point}, smoothly transitioning to close third-person follow as subject {action} down {structure}, finally landing on {moving_target}, dynamic motion blur, realistic physics.
```

### QA 检查清单
- [ ] 画面是否具备明显的超广角畸变与边缘运动模糊？
- [ ] 是否成功表现了明显的空间高度下降或穿梭狭窄空间的动作？
- [ ] 主观视角（POV）下的前景（双手/道具）是否保持相对稳定？
- [ ] 跑酷长镜头是否无跳切，机位过渡是否连贯？

### 常见避坑
- **运镜过慢**：模型容易降速变回普通航拍，必须用 `extreme speed` 和动作动词强制提速。
- **穿缝穿模**：穿过极窄缝隙时，模型易将两侧物体错误融合，需确保缝隙在提示词中被描述为通道而非实体。
- **主体崩坏**：在长镜头中写入过多动作会导致人物变形或瞬移，每个机位阶段只写一个主要物理交互动作。
