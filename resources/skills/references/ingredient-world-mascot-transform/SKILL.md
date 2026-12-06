---
name: ingredient-world-mascot-transform
description: "为品牌IP或吉祥物制作「原料世界冒险+口味变装」短动画：把产品成分做成关卡场景，角色闯关后以魔法少女式变身换上对应口味的服装。当用户说「做个吉祥物新品动画」「让IP变装展示口味」「原料冒险风广告」「魔法少女变身式产品片」「水彩风品牌动画」时使用。"
---

# 饮品原料世界观 + 魔法少女式口味变装（品牌IP动画）

把饮品原料做成冒险世界（珍珠河、果冻台阶、水果树），让品牌IP每闯过一关就像魔法少女一样换上对应口味的服装；水彩手绘质感和暖色光效让产品卖点变成角色成长的节点。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 饮品、零食、甜品等有多种口味或原料的产品宣传
- 品牌IP或吉祥物需要展示新品或联名款
- 赛事或创意短片中需要把卖点融进叙事
- 需要重复结构（多章节变身）来串起多个SKU

## Inputs

- IP角色设定图或描述（外形、固定配件）
- 2~4个原料或口味，以及各自代表色
- 目标时长和画幅
- 风格偏好（默认水彩手绘动漫）

## Workflow

1. 为每个原料确定场景隐喻（地形、障碍、载具）和主色
2. 为每个原料设计服装：原料图案、颜色和配件挂饰
3. 生成角色基础设定图和各服装版本，锁定脸部和比例
4. 每章写镜头表：进入动作→闯关→接触原料→变身→特写
5. 按镜头生成关键帧，变身镜头要准备首尾两帧
6. 图生视频生成每个镜头，动作镜头加速度线和烟尘，变身镜头加放射光效
7. 章节之间用抛射、跳跃或道具转色衔接
8. 剪辑：动作段快切，变身段留足时长，加配乐和变身音效，统一调色

## Techniques

- **产品原料世界观化**：把产品成分逐一换成场景元素：珍珠→巨石或漂浮障碍，奶茶→河流，果冻→台阶方块，水果→树上的果实或道具。每个场景只围绕一种原料展开，主色跟着原料定。（见镜头 1, 2, 3, 5）
- **口味即变装（魔法少女式变身）**：每个章节结尾，让角色接触该章节的代表原料，触发变身：原料碎片放射状飞散，加光束和粒子，角色换上印有该原料图案的服装，配件（如头冠挂件）也同步换成该原料。用同一个身体加不同服装，表现不同的口味。（见镜头 4, 6）
- **借用游戏关卡语法**：把镜头切成横版平视，用原料做阶梯平台，并在终点放上奖励道具（水果片），让观众立刻读懂「闯关→奖励」，同时为变身做铺垫。（见镜头 3）
- **抛射起落 + 多机位动作链转场**：用爆炸或冲击把角色抛起，下一个画面落在新场景的载具上，再换正面、背面机位切几次，让场景切换靠动作连续性完成，而不是靠淡入淡出。（见镜头 1）
- **道具作为色调转折点**：在追逐段结尾放一个属于下一章节的道具（果冻方块），在同一个镜头里把背景色从棕红换成粉橙，完成章节交接。（见镜头 2）
- **特写重建情感**：每次进入新章节，先给角色的大眼睛特写和微笑，再进行变身，让观众的情绪在高光之前先有一个停顿。（见镜头 5, 6）

## Structure of the reference

- Format: 16:9, 26.43 s, 6 shots — 中快节奏：检测到6个镜头，按选段总长约13.6次切换/分钟（全片15.69次/分钟）。镜头1内部有多次机位变化（爆炸近景→船头正面→船尾背面），疑似是检测漏掉的快切或生成片段内部的跳切，所以实际体感更快；变身镜头和特写镜头会适当放慢。
- Hook: 选段开头是一个爆炸冲击近景：白色圆形角色从棕色烟尘和黑色珍珠堆里被抛出来，随后立刻落在小木船上划桨，前3秒就交代了「被抛射→落水→追逐开始」的动作链。
- Beats: 抛射起落：角色被爆炸抛起，落到珍珠河的小船上 → 追逐：多机位划船，背景是火山、滚落的珍珠和熔岩 → 转折：小船靠上果冻方块，场景从棕褐色切到粉橙色晚霞 → 游戏关卡：横版视角，角色跳上果冻台阶，台阶顶上放着西柚片 → 变身1：水果飞散、光束放射，角色换上水果图案披肩 → 新章节：秋日梨树和雪山，角色落进雪堆 → 特写：角色睁眼微笑，头冠挂件换成对应水果 → 变身2：抱住梨，闪光中换成印有梨图案的薄荷绿卫衣

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 31.5–39.0 | CU→MS→MS（镜头内多次换机位） | 冲击震动后跟随前推，结尾是背后跟拍并带速度线 | cut | 作为过渡，把角色从上一场景带进水上追逐，用动作连续性维持节奏 |
| 2 | 39.0–44.1 | WS→MS | 前景珍珠遮挡下的低机位，角色冲进画面；后段切成侧面静态构图 | cut | 给追逐一个紧张的高点，再借果冻方块完成色调和世界的转折 |
| 3 | 44.1–45.8 | MS | 横向跟随平移 | cut | 用观众熟悉的游戏语法（台阶、问号箱式撞击）制造趣味记忆点 |
| 4 | 45.8–48.4 | MS | 静态居中，光束放射 | cut | 变身高光：把产品口味直接变成服装，强化卖点记忆 |
| 5 | 55.4–58.8 | WS→CU | 从远景推进到面部特写（或切到特写） | cut | 进入新的口味章节，用面部特写重新建立观众和角色的情感连接 |
| 6 | 58.8–64.9 | MCU | 轻微推近，结尾加闪光 | cut | 第二次变身形成重复结构，落点在新品口味上 |

## Prompt templates

### 原料冒险场景

```text
watercolor hand-drawn anime style, {mascot_description} {action} through a world made of {ingredient}: {ingredient_as_terrain}, {background_landmark}, dominant {palette} colors, ink outlines, dynamic motion lines and splashes, {camera_angle}, 16:9
```

### 游戏关卡镜头

```text
side-scrolling platformer composition, watercolor anime style, {mascot_description} jumping between staircase blocks made of {ingredient}, a {reward_item} on the top block, {sky_description}, horizontal tracking camera
```

### 变身首尾帧

```text
magical girl transformation, watercolor anime style, {mascot_description} floating centered above a {pedestal}, pieces of {flavor} bursting outward in a radial ring, golden light rays and sparkles; end frame: mascot now wearing {outfit_description} printed with {flavor} motifs, crown charm shaped like {flavor}, {sky_description}
```

### 情感特写

```text
close-up watercolor anime portrait of {mascot_description}, big glossy eyes, rosy cheeks, gentle smile, {accessory_detail}, soft {palette} background with {scene_elements}, falling sparkles
```

## QA checklist

- 每个场景能一眼看出用的是哪种原料
- 每章有一次明确的变身，服装图案和配件都对应该原料
- 角色的脸、体型和固定配件在所有镜头中保持一致
- 每章主色区分明显，章节之间有动作或道具衔接
- 动作段节奏明显比变身段和特写段快
- 水彩描边质感在全片保持统一

## Pitfalls

- 图生视频变身时角色脸部容易漂移，必须用首尾帧并锁定设定图
- 原料放大成场景后可能看不出是什么，要保留标志性形状和高光
- 章节过多时每段太短，变身看不清，2~3章最稳
- 所有镜头都快切会显得乱，变身和特写要留出停顿
- 不同模型生成的画风不一致，需要在后期统一调色
- 使用他人品牌IP需要授权，模板中用自有角色替代

## Likely tools

Midjourney / Niji 或类似的动漫风图像模型（用于角色设定和关键帧）, 可灵 Kling / 海螺 Hailuo / Vidu 等图生视频模型, 剪映/CapCut 或 Premiere 剪辑 — 推测流程：先固定IP角色设定图（多套服装版本）→按章节生成水彩风关键帧（首帧和尾帧，变身前后各一张）→用图生视频或首尾帧生成补间和变身→剪辑时加光效、粒子和配乐，输出60fps可能经过插帧。 (confidence: low)

## Open questions

- 无法听到音频，配乐、音效和是否有旁白均为推测
- 镜头1内部的多次机位变化是检测漏切还是单个生成片段，无法确定
- 筛选描述提到「问号箱撞击」，但关键帧中没有直接看到问号箱
- 具体使用的生成模型和是否手绘修帧无法确认
- 60fps可能来自插帧，原始生成帧率未知
- 选段外的剧情（开头和结尾）未分析
