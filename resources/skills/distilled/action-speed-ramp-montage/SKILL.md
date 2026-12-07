---
name: action-speed-ramp-montage
description: "该技能将复杂的动作戏拆解为“蓄力—爆发—反馈”三个节拍，结合极特写跳切与命中瞬间的速度斜坡（Speed Ramp），制造强烈的打击感与爆发力。通过局部特写与粒子遮挡规避 AI 全身打斗易崩坏的缺陷。当用户要求“做一段打击感强的打戏”、“动作戏剪辑总是软绵绵的”、“需要快慢交替的动作高潮”、“想要动漫/电影感的高燃对决片段”、“加个慢动作爆点”时触发。"
---

# 动作拆解与速度斜坡蒙太奇 (Action Breakdown & Speed Ramp Montage)

## 概述 (Overview)
本技能提取了高质量动作视频的核心逻辑：不依赖 AI 生成极度复杂的“多人全身缠斗”，而是将动作戏抽象为**“蓄力—爆发—反馈”**的视觉节拍。通过远景与极特写的尺度跳变、命中瞬间的速度斜坡（Speed Ramp）、以及利用粒子（火花/尘土/碎屑）掩盖 AI 肢体崩坏，来构建凌厉的物理打击感与爆发力。适用于任何格斗流派、机甲对战或体育极限动作。

## 何时使用 (When to Use)
- 用户需要生成一段具有强烈爆发力和重量感的 AI 动作/格斗片段。
- 用户抱怨其生成的 AI 动作片段“轻飘飘”、“像塑料”、“四肢容易粘连崩坏”。
- 用户的提示词包含：“打击感”、“蓄力到爆发”、“慢动作高潮”、“快慢交替剪辑”、“微距一击”。
- 场景涉及力量悬殊的对决、强烈的敌我冲突或硬核机械/冷兵器交锋。

## 输入变量 (Inputs)
- **角色设定 (Characters)**：冲突双方的外观、武器、互补色或体型差（如：巨型机甲 vs 灵敏刺客）。
- **场景与光影 (Environment & Lighting)**：主场景描述及光线设定（强力推荐逆光、侧逆光或高反差低调光）。
- **标志性介质 (Particles/Props)**：用于表现物理冲击的粒子（火星、汗水、石屑、水花、能量光弧）。
- **目标画幅 (Aspect Ratio)**：如 16:9, 2.35:1 或 9:16。

## 工作流 (Workflow)

### 1. 结构拆解：三拍节拍表
不要试图在一个长镜头内完成完整的对打，将动作拆分为三个阶段分别生成：
- **阶段一：蓄力与压迫 (Charge)**。使用极特写（眼神、紧握的武器、发光的引擎）或远景对峙，积累动能。
- **阶段二：爆发与命中 (Burst)**。使用局部特写记录武器或拳头的接触点，必须带有飞溅的微粒与动态模糊。
- **阶段三：反馈与余波 (Feedback)**。使用大远景展示滑退、跌倒，或切换到情绪特写展示受击方反应。

### 2. 生成管线与机位调度
- **跳变剪辑 (Scale Jumps)**：机位在“大远景（交代环境）”和“极特写（展现质感）”之间进行硬切，省略无聊的中景过渡。
- **贴地与越肩 (Low Angle & OTS)**：使用极低机位贴地拍摄以增加动作重量感；或使用越肩镜头表现射击/冲刺的视线引导。
- **局部替代全身 (Local over Global)**：在物理接触最激烈的瞬间，只生成局部（如两把武器交叉、脚踩碎石、拳头打出汗水），这是防止 AI 生成出多余肢体的核心秘诀。

### 3. 后期与速度控制 (Speed Ramp & Audio-Visual Sync)
- **速度斜坡 (Speed Ramp)**：在剪辑软件中，动作起势保持 100% 或 120% 正常速度；在**命中接触的前 3 帧**迅速降速至 30%~50% 并保持 0.3~0.6 秒；随后在 4~8 帧内迅速回速至 100%。
- **音画硬切 (Audio-Visual Hard Cuts)**：将上一镜头的视觉最高点（如慢动作击中面部）与下一镜头的听觉重音（如沉重的金属落地声、低频轰鸣）对齐在同一帧，不使用转场特效。

## 提示词模板 (Prompt Templates)

### 1. 蓄力/对峙 (Charge - Wide/ECU)
> **远景对峙**：Wide shot, {Character A} and {Character B} facing off in {Environment}, {Lighting}, high contrast, dramatic shadows, wide angle perspective, tension.
> **局部特写**：Extreme close up on {Character/Weapon details}, {Lighting} highlighting the textures, subtle camera drift, preparing to strike, intense focus.

### 2. 爆发/局部命中 (Burst - Micro Impact)
> **微距交锋**：Macro close up of the exact impact moment: {Character A's weapon/fist} striking {Character B/surface}, extremely heavy impact, {Particles: sparks/sweat droplets/stone debris} bursting outward, heavy motion blur, handheld camera shake, cinematic low-key lighting.

### 3. 受击/空间反馈 (Feedback - Slide/Fall)
> **击退反馈**：High-angle wide shot, {Character B} sliding backwards violently across the ground, {Dust/Smoke/Water} kicking up from their feet, resisting the enormous impact force, dynamic motion, epic scale.

## 验收清单 (QA Checklist)
- [ ] **是否规避了复杂的全身扭打？** 激烈的肢体碰撞是否替换为了局部特写或利用粒子遮挡？
- [ ] **是否存在尺度跳变？** 镜头群中是否包含了极特写（ECU）与远景（WS）的剧烈切换？
- [ ] **速度控制是否精准？** 慢动作是否仅在“身体/武器交接的瞬间”开启，而不是从头慢到尾？
- [ ] **物理介质是否丰富？** 命中点是否有飞散的汗水、火花或碎屑来体现力量的传递？
- [ ] **光影连贯性：** 相邻跳切的镜头之间，主光源方向和色温是否保持了一致？

## 避坑指南 (Pitfalls)
- **全程慢动作**：会导致画面失去爆发力，变成“太空漫步”。慢动作必须与极快帧结合使用。
- **过度依赖 AI 理解打斗**：不要写“两人正在激烈打斗并把对方摔倒”，AI 会生成融化在一起的肢体。改为写“一个挥舞重拳的动作残影”接“一个人重重摔在地面的远景”。
- **忽略受击反馈**：打斗没有受击方的物理滑退、形变或场景破坏，会让攻击看起来像打在空气上。

## 示例场景 (Examples)
- **复古科幻对决**：战士飞扑越过车顶开火（常规速度） -> 硬切到枪口火星击中机甲装甲的极特写（30% 慢动作，火花飞溅） -> 硬切机甲无伤站立的压迫感中景（恢复正常速度）。
- **动漫高燃放波**：角色面部低角度怒视特写（蓄力光环） -> 局部手部发力特写（爆发） -> 大远景敌方在地面急速向后滑行，脚下带起巨大的烟尘（反馈）。
- **武侠水墨冷兵器**：极特写靴子踩在斗笠上（压制建立） -> 慢动作空中翻滚（腾空势能） -> 两把剑交叉点微距特写，迸发水墨特效遮挡面部（爆发掩盖 AI 瑕疵）。
