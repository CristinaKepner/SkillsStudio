---
name: pov-first-person-immersion
description: "建立第一人称主观视点（POV）与沉浸式体验的视频生成技能。通过使用前景锚点（如手部动作、载具仪表、遮挡物）、低机位贴地仰拍、极速前视运动模糊以及经典的视线匹配逻辑，强迫观众代入角色的视线或物理位置。适用于需要极强临场感的情境，如日常第一人称交互、极速竞速跑酷、主观悬疑窥探以及极端视角的喜剧压迫感。当用户要求“第一人称代入感”、“FPV穿越/跟随”、“主观视点剪辑”或“强化观众的身临其境感”时触发。"
---

## 技能概述
本技能旨在通过摄影机位置设计、视线逻辑与前景物理交互，强迫观众代入角色的主观视点（POV），营造极强的“临场感”。无论是平静的日常互动、刺激的高速竞速，还是令人屏息的悬疑窥视，其核心都在于**构建清晰的视觉锚点（如伸出的手、操控台、遮挡物）与符合人类主观感知的物理反馈（如贴地感、视线高度、颠簸与动态模糊）**。

## 适用场景
- **动作与竞速**：需要极速冲刺、贴地飞行、FPV跑酷或追逐时，通过主观视点放大速度感与危险擦身感。
- **情感与交互**：通过第一人称视角的递物、触碰、眼神交流，拉近观众与画面中角色的心理距离。
- **悬疑与窥探**：通过前景遮挡与视线匹配（Eyeline Match），将观众限制在受限视野中，强化压迫感与紧张情绪。
- **非常规喜剧/压迫**：使用极端仰拍/俯拍视角，让角色直视镜头，产生“被审视”的独特临场感。

## 输入参数
- **主题与情境**：核心事件（如：高速追逐、递交物品、躲避危险）。
- **前景锚点**：强化主观视角的固定参照物（如：伸出的双手、方向盘、百叶窗、门缝）。
- **互动/动作类型**：发生的主观行为（如：极速前冲、递出物品、视线躲避）。
- **光影与氛围**：配合情绪的照明（如：逆光高对比、阴天压抑冷色、暖色治愈光斑）。

## 生成管线与工作流

### 1. 结构与机位设计 (Structure & Camera Design)
根据需求选择以下一种POV构建结构：
- **交互连续型**：固定前景手部位置与视点高度，在多个场景中重复单一交互动作（如递物），利用动作匹配进行场景横跳。
- **视线匹配型**：采用“看（主观特写）→被看（带前景遮挡的主观镜头）→反应（主观情绪）”的三段式结构。
- **极速长镜型**：设置从高到低或贴地的高速FPV路径，必须保留画面边缘/下沿的稳定前景（如手持道具或载具局部）。
- **压迫对视型**：将机位设定在极低或极高角度，角色直接对镜头产生互动或独白。

### 2. 运镜与画面质感 (Camera Move & Texture)
- **运动模糊与视差**：在高速场景中，使用低机位（贴近地面/墙面），利用近景的快速后掠与远景的慢速变化形成强视差，配合沿行进方向的运动模糊。
- **镜头畸变**：FPV或极端角度时，使用广角镜头（Wide-angle lens）指令，边缘产生轻微畸变以模拟真实人眼或运动相机质感。

### 3. 光效与声音设计 (Lighting & Sound Design)
- **光线引导**：在交互中利用交互物（如发光体）照亮角色的面部，建立视线与光源的物理联系。
- **听觉代入（BGM/SFX）**：音效是POV成立的关键。加入低频呼吸声、环境风噪、脚步摩擦声、引擎轰鸣或心跳声。音乐建议采用强化当前情绪（如急促鼓点或沉浸式氛围音）的曲目。

### 4. 工具生成建议 (Tool Pipeline)
- **图像先行（Image-to-Video）**：推荐先用 Midjourney 等图像模型生成带有明确“前景遮挡（Foreground Framing）”或“FPV视角双手入画”的稳定首帧，再导入 Kling / Runway / Seedance 等视频模型进行动态控制。
- **运动笔刷与指令**：在图生视频时，使用局部运动笔刷保持前景（如双手、仪表盘）静止，强迫背景产生后退或平移运动。

## 提示词模板

### 1. 前景交互与递物POV
```text
{画幅比}, FPV, first-person view, eye-level. Hands reaching out from the bottom foreground, handing a {道具} to a {人物角色} standing in {场景}. The character looks directly into the lens and smiles/reacts. The {道具} is sharply in focus, {光线环境}, shallow depth of field, intimate and highly immersive.
```

### 2. 贴地极速/飞行POV
```text
{画幅比}, FPV drone shot/POV shot, fast forward push-in. Hands holding {操控物/载具把手} stable in the lower frame, swooping down/speeding through {复杂环境/赛道}. Extreme low angle tracking near the ground, {粒子特效/扬尘/火花} interacting with the foreground. Dynamic motion blur on the edges, wide-angle lens distortion, high-speed cinematic action.
```

### 3. 视线匹配：带有前景遮挡的主观镜头
```text
{画幅比}, POV shot looking directly through {前景遮挡物,如百叶窗/门缝}. A {威胁或目标主体} is approaching in the distance within {场景}. The {前景遮挡物} is slightly out of focus in the immediate foreground, framing the shot tightly. High contrast cinematic lighting, suspenseful atmosphere, realistic depth of field.
```

### 4. 极端角度压迫POV
```text
{画幅比}, Extreme low angle POV, looking directly up at a {人物角色} who is looking down and interacting with the camera lens. The character is holding {荒谬或具有压迫感的道具}. The background shows a ceiling with {光源/场景细节}. Wide-angle distortion, intense character gaze, highly immersive.
```

## 验收清单 (QA Checklist)
- [ ] **视角纯粹性**：画面是否明确带有主观视点特征（如明确的前景手部、稳定的操控盘、遮挡物边缘）？
- [ ] **视线逻辑**：如果画面中有其他人物，他们是否精确地注视着镜头（代表观众）或交互道具？
- [ ] **相对运动一致性**：在极速POV中，前景参考物（手、载具）是否保持相对稳定，只有背景产生正确的物理运动模糊和视差？
- [ ] **物理交互合理性**：手部动作与环境/道具接触时是否有合理的物理反馈（如光线反射、尘土飞扬）？
- [ ] **景深控制**：前景遮挡物是否做到了适度的虚化（Shallow depth of field），从而成功将焦点推向中景/远景的主体？

## 避坑指南 (Pitfalls)
- **前景遗失**：仅在提示词中写“FPV”，但没有指定固定在画面下方的前景参照物，导致镜头变成普通的广角推拉，失去第一人称代入感。
- **主角变形瞬移**：在极速长镜头的提示词中一次性描述过多的复杂动作，导致主体结构坍塌。应在一个镜头内专注维持一条连续的运动轨迹。
- **打破第四面墙错误**：在视线匹配（看与被看）的剪辑逻辑中，切到客观镜头时角色视线没有对接好上一镜的主观位置，造成空间关系混乱。
- **滥用运动模糊**：把整个画面糊成一团。正确的速度感来自“清晰稳定的前景参照”与“被拉丝模糊的背景路线”之间产生的强烈反差。

## 结构示例 (Examples)
1. **极速载具追逐（动作类）**：镜头处于贴地视角，画面下沿稳稳露出车轮或驾驶室仪表盘，前方的障碍物伴随强烈的运动模糊快速向两侧掠过，产生物理擦撞的火花。
2. **多人多景递接循环（交互类）**：画面中央是道具和伸出的主观双手，通过相同的递物手势和道具落点，硬切穿梭于不同时间地点的角色面前，角色均望向镜头做出情绪回应。
3. **遮挡物窥探（悬疑类）**：先给角色在暗处偷看的特写，切出带有强烈模糊门缝前景的主观视野，最后切回角色后退喘息的反应，利用视点交替放大压迫感。
