---
name: ai-narrative-shot-language
description: "为 AI 叙事短片（约 30 秒至 5 分钟，含电影节/参赛风格作品）设计并生成可迁移的电影化镜头语言：先把故事拆成段落功能（钩子、转折、过渡、高潮、收束、片尾），再定视角与机位高度、选定贯穿母题与符号场、写构图与运镜、排剪辑节奏与声音，最后才落到逐镜提示词。覆盖的具体做法包括前景遮挡画框加推镜揭示、与人物崩溃同步的后拉、画外台词触发坠物代替反应脸、窄缝关门接黑屏、只拍结果的打击反馈、四拍动作链快切、微距一击接击飞翻滚、微观特写接宏大远景的情绪反差、过肩逆光单镜头张力、冷暖分区与动机光源配色。当用户说「AI 叙事短片分镜」「镜头语言」「情绪高潮怎么拍」「转场和黑屏怎么用」「母题道具怎么设计」「AI 短片节奏」「无对白叙事」「cinematic shot language for AI short film」时使用。"
---

# AI 叙事短片镜头语言

## 概览

把一段 AI 叙事短片拆成六个可执行的决策层：**段落功能 → 视角 → 母题 → 构图与运镜 → 剪辑节奏 → 声音**，最后才写提示词。顺序不能反：先定这个镜头要干什么，再决定它长什么样。反过来做，提示词写得再漂亮，成片也只是好看的素材堆。

从五部参赛风格短片中反复出现的共性，可以压成三条原则：

1. **一个镜头只承载一条动作链。** 视频模型在一条提示里塞两个以上动作就会节奏错乱、肢体变形、表情崩坏。动作复杂就拆段生成，在剪辑里接起来。
2. **情绪靠身体高度、空间距离、物件状态外化，不靠台词解释。** 蹲下→跪下→抱膝埋头是情绪下坠；后拉把人缩到画面三分之一是孤立；烛台已经倒地还在冒烟，是震惊。
3. **悬念来自信息差，揭示来自遮挡物的移开。** 观众先看到威胁、角色不知道；前景物移开或门合上，答案才给，或者永远不给。

这套语言对模型不敏感：Kling、Veo、Seedance、Hailuo、Higgsfield 一类图生视频模型都能用，关键帧可用 Midjourney、Flux、Nano Banana、Soul 一类图像模型。真正决定成败的是镜头设计，不是模型档位。

## 何时使用

- 用户要给 AI 叙事短片写分镜、改运镜，或说「这段怎么拍才电影感」。
- 需要设计一个明确的叙事节点：开场钩子、转折、情绪高潮、危机收束、片尾 CTA。
- 想用无对白方式讲清关系或情绪变化（丧亲、等待、低估对手、得知坏消息）。
- 想把抽象情绪（思念、遗憾、恐惧）变成可拍的画面。
- 需要为 AI 生成的动作段/打斗段设计剪辑节奏，并掩盖模型的肢体缺陷。
- 已经有一堆零散生成片段，需要用转场、黑屏、声音把它们串成段落。

不适用：纯产品展示、口播讲解、单镜头空镜壁纸、MV 卡点混剪——那些不靠叙事功能驱动。

## 输入

先收齐这些；缺关键项就直接问，不要自己脑补。

| 输入 | 说明 | 缺省时的处理 |
| --- | --- | --- |
| 故事一句话 + 世界观 | 谁、在哪、失去或得到了什么 | 必须问，不能猜 |
| 段落要表达的情绪功能 | 钩子 / 转折 / 过渡 / 高潮 / 收束 / 片尾 | 按用户目标推荐 |
| 主角设定 | 人数、年龄、服装、脏污或磨损程度、参考图 | 建议先生成定妆图 |
| 单个母题道具 | 与角色身份绑定的实物 | 提议 2–3 个让用户选 |
| 场景与主光源 | 外景/内景，雾、火、夕阳、夜雨、晨光 | 每段指定一个 |
| 画幅与时长 | 默认 2.39:1，单段 20–30 秒 | 默认值 |
| 模型与单镜生成上限 | 决定拆几段 | 按 5–10 秒规划 |
| 是否需要声音方案 | 黑屏音、J-cut、音乐起落 | 默认给建议 |

## 工作流

### 1. 定段落功能（一次只给一个）

六种功能，各有专属做法：

- **钩子**（1–3 秒）：一个说不清的问题——「谁死了」「墙是什么」「他为什么趴在地上」。用尺度对比、遮挡剪影、异常动作。
- **转折**：信息差被打破。两种实现——遮挡物移开（推镜揭示），或画外台词落下后不拍反应脸而拍物件坠落。
- **过渡**：情绪喘息或反差。微观细节（分食、递物）接宏大远景，暖一下立刻收走。
- **高潮**：后拉崩溃、蓄力觉醒、四拍动作链、微距一击。
- **收束**：只拍结果。被摧毁的环境、遗落的武器、燃烧的建筑加大远景落幅。
- **片尾**：1–1.5 秒快切，收在冲击帧上。

一个段落只留一个主功能。两个功能会互相稀释，情绪落不下来。

### 2. 写情绪曲线（三拍）

每段写成三拍，标出起止情绪：

- 情绪反转型：悲伤揭示 → 奇观中的希望 → 同一奇观中的崩溃。
- 危机型：观众看到威胁 → 省略袭击 → 最吵的特写对冲 → 反击 → 落幅。
- 力量悬殊型：疑虑 → 利落行动 → 全力一击看似得手 → 被掀翻、静止。

三拍定完，镜头数量基本就定了（通常 3–8 个）。

### 3. 定视角与机位高度

机位高度就是立场，先选一种，全段贯彻：

- **地面机位**：压迫、无助、贴身。角色趴/爬/倒地时必用。
- **角色视线高度**（儿童、坐姿者）：把观众放进角色的身体里。
- **高位俯拍大远景**：交代规模，让角色小到可以被忽略。
- **过肩 + 前景剪影占画面三分之一**：观众变成施动者。
- **同一段落交替**：先俯拍给规模，再降到角色视线给感受，两个信息各占一半。

### 4. 选母题与符号场

**母题道具**：一个与角色身份绑定的实物，跨镜头重复出现，至少承担两种功能（道具/武器、情绪符号、转场连接、幽默点）。定完写进角色描述词，每个镜头都带。

**符号场**：把抽象概念换成可大量复制的实物（信件、照片、羽毛、纸鹤、钥匙），铺满场景并从空中飘落，数量夸张到超现实，排布要有图形感（环形、满铺、小径）。同一符号场出现两次，第二次配相反的表演，观众记得第一次，第二次就更重。

### 5. 构图层

- **前景遮挡画框**：选与主题相关的对称物放前景左右，中间留窄缝，主角在缝隙里虚焦。前景物本身就讲了故事（双棺 = 失去双亲，合拢的门 = 命运关闭）。
- **窄缝 / 框中框**：竖向窄框制造压迫；框内人物向镜头伸手，动机要模糊（求救或阻拦都说得通）。
- **前景虚化包裹**：镜头与人物之间放有温度或有意义的前景物（火焰、草叶、肩背），对焦在中景，出偷窥感或亲密感。
- **尺度对比**：巨大结构（墙、龟、建筑）占画面一侧，人缩成一点。
- **只留必要信息**：一个画面里最多两个视觉重点，其余压暗或虚化。

### 6. 运镜层

只选一种主运镜，并且把它和身体动作绑定写进同一条提示：

- **推镜揭示**：前景物移出画面 + 缓慢推近，收在克制的面部近景。
- **同步后拉**：dolly out 的起点必须与人物下沉/跪下/仰头在同一秒发生，收在人物约占画面三分之一。慢起慢收，匀速机械会变成「展示环境」。
- **固定或极缓推进**：情绪交给表演和台词字幕，镜头不动。
- **手持 + 动态模糊**：只用于打斗或冲击，主动牺牲清晰度换取可信度。
- 其余一律「静止」，别为了动而动。

### 7. 剪辑节奏表

| 段落功能 | 镜头数 | 单镜时长 | 剪辑率 | 留白 |
| --- | --- | --- | --- | --- |
| 钩子 / 悬念 | 1–3 | 2–6 秒 | 低 | 可接 0.3–0.6 秒黑屏 |
| 情绪高潮（后拉、长镜头） | 1 | 8–11 秒 | 极低 | 段末留 1–2 秒静止 |
| 动作链 | 4–6 | 0.6–1.5 秒 | 40–50 刀/分 | 中间插一条空间镜头喘息 |
| 段落句号（关门 / 黑屏） | 1 | 2.4–3 秒纯黑 | — | 声音承担全部信息 |
| 收束落幅 | 1 | 3–6 秒固定大远景 | 低 | 定格 |
| 片尾快切 | 2–3 | 1–1.5 秒 | 40 刀以上 | 收在冲击帧 |

两种黑屏不能混用：**省略暴力/突袭的黑屏 0.3–0.6 秒**，太长像播放故障；**作段落句号的黑屏 2–3 秒**，短了悬念立不住。

### 8. 转场与声音

转场优先级：硬切 > 黑屏 > 遮挡物转场（门、墙、身体） > 光效转场 > 溶切。溶切最容易显得业余，只在时间跳跃时用。

声音四件套：

1. **环境底噪不断**：雨、火、风、水流，让画面永远有呼吸。
2. **黑屏处放一个干脆的打击音**（关门、闷响、砍击），让黑有内容。
3. **J-cut**：声音比画面提前 3–8 帧进来（尖叫、台词、玻璃碎），切点就不生硬。
4. **音乐抽空**：击倒、揭示、黑屏的瞬间让配乐整体掉下来 0.5–1 秒，冲击翻倍。

### 9. 生成、筛选与返工

1. 先出角色定妆图（正面、侧面、两种表情），锁服装主色和画风描述。
2. 逐镜写提示词：一条动作链 + 一种运镜 + 一个主光源 + 画幅与质感词。
3. 每镜抽 3–6 条，按 QA 清单挑，不要凭第一眼挑。
4. 动作链过长就拆成两段（例如「跑停」与「坐下抱膝」分开生成再无缝接）。
5. 生成不出来的关键动作，改设计而不是硬磕：门不动就切黑，前景物变形就改成固定前景 + 推镜。
6. 剪辑里统一调色、颗粒、暗角、遮幅，最后配音效与配乐。

## 提示词模板

模板用英文，因为图生视频模型对英文动作词更稳；占位符保留花括号。完整版见 `templates/prompts.md`。

**1. 前景遮挡揭示推镜**

```
Cinematic {aspect}, {weather} day at {location}. Two {foreground_objects} fill the extreme left and right foreground symmetrically, forming a narrow gap. Far behind, out of focus, {protagonist} stands alone holding {prop}. The {foreground_objects} slowly {exit_motion} out of frame as the camera pushes in through the gap, ending on a close-up of {protagonist}'s still, restrained face. {cold_grade}, soft diffuse light, shallow depth of field, film grain.
```

**2. 同步后拉崩溃**

```
Cinematic {aspect}, {protagonist} in {costume}, tears on face, starts in close-up; camera slowly dollies back as {pronoun} collapses to {pronoun_possessive} knees on {ground_surface} and throws head back crying out at the sky; {environment} revealed behind, wide empty space around the figure, {light_condition} soft diffused light, muted {palette}, film grain, shallow depth of field deepening as the frame widens.
```

**3. 符号场俯拍转跟随**

```
Cinematic {aspect}, high overhead extreme wide shot of {enclosed_space} covered with hundreds of {symbol_objects} arranged in a {pattern}, more {symbol_objects} drifting down; {protagonist} enters small in frame. Then camera at {protagonist_height} eye level follows {protagonist} in {costume} turning in wonder and looking up at the falling {symbol_objects}; {secondary_figure} blurred in the background. Soft overcast daylight, {warm_grade}, grain.
```

**4. 同场景肢体情绪下坠**

```
Cinematic {aspect} frontal symmetrical shot, {space} carpeted with {symbol_objects}, {dark_background} behind. {protagonist} runs toward camera, slows, stops with arms limp staring down, then sinks to sit among the {symbol_objects}, hugging knees and burying face. A few {symbol_objects} keep drifting down. Camera at eye level, static or slow push in, soft overcast light, {warm_grade}, melancholic stillness, film grain.
```

**5. 威胁剪影 + 遮黑**

```
2D cartoon animation, thick outlines, flat colors, {weather} night at {location}, {victim} sitting alone in a small pool of warm light, a tall black silhouette of {threat} slowly rising behind them unnoticed, cold blue-grey palette, static camera, {duration}s, ends on a hard cut to black.
```

**6. 暗场聆听（画外台词前置）**

```
Near-darkness interior, extreme close-up of {character}'s hand pressed flat against {barrier_surface}, face in profile leaning on it, listening intently, faint cool rim light on knuckles and cheek, static camera, almost no movement, {aspect} film look, heavy shadows.
```

**7. 坠物慢镜代替反应**

```
Floor-level low angle, slow motion, {prop} lying fallen on {floor_material} in the foreground, {residual_detail} rising from it, out of focus in the background {character} in {costume_color} running toward {exit}, {interior_details}, cold muted grade with {accent_color} accents, {aspect}.
```

**8. 四拍动作链（发射 / 命中 / 空间 / 收束）**

```
Over-the-shoulder shot of {protagonist} in {costume} firing {weapon}, {projectile} trailing toward {target_location}, {environment}, warm backlight, mist, cinematic motion.
```

```
Close-up in {dark_location}: {projectile} strikes and embeds into {target_object}, single hard side light, black background, dust particles, macro detail.
```

```
High-angle aerial view of {connecting_element} stretched across {vast_terrain}, a line of small figures {traversal_action}, swirling mist below, epic scale, rim light on rocks.
```

**9. 微距一击 + 击飞倒地**

```
Macro close-up of {protagonist} with eyes shut in effort, driving {signature_prop} into a crack in {opponent_surface}, debris flying, side light, impact moment. Then {protagonist} is violently knocked back and tumbles across {floor_surface}, heavy motion blur; ending ground-level low angle of {protagonist} lying unconscious, dust, lens flare with chromatic aberration, stillness.
```

**10. 过肩逆光单镜头张力**

```
Over-the-shoulder shot from behind {hero} in dark silhouette occupying the right third of frame, holding {weapon}, watching {target} in {setting} with {atmosphere} and god rays streaming through, backlit golden haze, sparkling highlights; {hero} slowly raises and readies {weapon}, {target} startles and {escape_action}, single continuous shot, cinematic {aspect}.
```

## QA 检查清单

逐条对着关键帧或成片看，答「否」就回去改。

1. 开场 1–3 秒是否有说得出但答不上的问题（谁、怎么回事、那是什么）？
2. 前景遮挡物是否对称、占满两侧，主角在缝隙中虚焦可辨？
3. 揭示结束是否落在克制的面部近景，而不是夸张表情？
4. 后拉的起点是否与人物下沉/仰头在同一秒内发生？结束时人物是否约占画面三分之一、背景空旷？
5. 若用物件代替反应，转折前后是否一个正脸反应特写都没给？
6. 坠物是否在地面高度的前景、清晰可辨、带慢动作，且已经倒地而不是悬浮？
7. 黑屏时长是否与功能匹配（突袭省略 0.3–0.6 秒 / 段落句号 2–3 秒）？黑屏处是否有声音？
8. 快切镜头是否多在 0.6–1.5 秒，长镜头是否 ≥6 秒，同段内是否有明确的反差？
9. 动作链是否包含一条空间镜头（俯拍或全景）交代地理关系？
10. 打斗或复杂肢体交互是否用动态模糊、局部入画、前景遮挡掩护过？
11. 母题道具是否在至少 3 个镜头出现，并承担至少两种功能？
12. 同一符号场两次出现时，地点、服装、数量是否一致，表演是否明确相反？
13. 每个段落是否只有一个主光源动机，配色能从它推导出来？
14. 过肩镜头前景剪影是否够暗、目标是否落在光束里？
15. 角色脸、服装主色、画风（描边/毛发/颗粒）跨镜头是否一致？
16. 若无对白，情绪变化是否单靠画面就能读懂？
17. 每个镜头是否只有一条动作链，没有中途转向、没有人等动作？

## 常见陷阱与改法

- **一条提示塞多个动作** → 模型漏掉中间步骤或表情崩坏。拆成「跑停」「坐下」两段生成再无缝接。
- **后拉过快或匀速** → 变成展示环境而非情绪退场。慢起慢收，起点与身体动作对齐，多抽几条择优。
- **人物在后拉时动作滞后变形** → 用首尾帧控制，或让动作在段首两秒内完成，后段只留后拉。
- **符号物太少或排布杂乱** → 看起来像垃圾散落。数量要夸张到超现实，排布给图形感。
- **飘落物体悬停、穿模、数量突变** → 拆段生成，只取 2–3 秒；必要时改成静态满铺 + 少量后期叠加。
- **前景物移出时变形闪烁** → 改成固定前景 + 推镜穿过缝隙，或干脆首尾帧控制。
- **两次回到同一场景布局不一致** → 固定场景参考图和服装参考图，符号数量写成常量。
- **卡通描边抖动、变成 3D 质感** → 提示词写明 flat 2D、thick clean outlines，并锁定画风参考图。
- **魔法/能量色与环境色接近** → 火场里放橙色魔法等于没有。觉醒色必须与环境互补（红橙火配荧光绿，冷蓝夜配紫色）。
- **打击镜头太长** → 超过 1.6 秒冲击就散了。压到 0.8–1.6 秒，用震动和声音补。
- **黑屏太长像播放故障** → 省略型黑屏 ≤0.6 秒，且必须有声音填充。
- **暗场镜头压成全黑** → 至少保留一道轮廓光，输出前看一遍压缩后效果。
- **远景放太久稀释情绪** → 1–1.5 秒就切走，让温暖在苍凉里停一下就走。
- **逆光过曝冲掉剪影** → 提示词里直接写 silhouette、deep shadow、rim light。
- **各段色调割裂** → 用统一的颗粒、暗角、对比度曲线串联，别让每段像不同片子。
- **在模板里用真实人物姓名或既有 IP 角色** → 一律换成原创设定描述。

## 示例

**示例一｜符号场两拍反转（约 28 秒，3 镜）**
主题是渔村孩子等待出海未归的父亲。现实段：雨夜码头，前景两根系缆桩对称夹出窄缝，孩子在缝里虚焦握着父亲的旧手套；桩上的缆绳滑脱、桩影下沉，推镜到孩子克制的脸，冷蓝灰低饱和。奇观段：俯拍圆形晒鱼场铺满上千只纸船，空中还在落；降到孩子视线跟随他仰头笑，暖调复古胶片。反转段：同一场地正面构图，孩子跑向镜头、停住垂臂、坐下抱膝把头埋进膝盖，纸船继续飘落。情绪同符号、反向承载。

**示例二｜危机—反击—收束（约 24 秒，8 镜）**
雨夜木屋，孤身角色在门廊暖光斑里，黑色剪影在身后升起，角色毫无察觉；袭击瞬间切黑 0.4 秒，配一记干脆砍击音；黑屏尾部 J-cut 进一声尖叫，硬切到同伴大特写（0.8 秒），再切围炉群像全景。反击：3 秒固定特写，恐惧→皱眉握紧武器→眼睛与武器燃起荧光绿，火场红橙做底；插 1 秒老鼠沿木板对角线逃窜；全身亮相举起发光武器；直接切被摧毁的房间与敌人遗落的武器（1.5 秒，无人物）。收束：紫色能量环 → 幸存者跪在燃烧木屋前 → 固定大远景落幅。

**示例三｜一句台词触发的转折（约 12 秒，3 镜）**
高潮镜头之前先给近景：老人满脸泪痕、嘴角颤抖；镜头开始后拉，与他跪坐仰头同期发生，拉到只占画面三分之一，背景是空旷石院。转折：近乎全黑，一只手贴门、侧脸靠门聆听，静止 4 秒，字幕台词分两句落下；台词结束的瞬间不拍震惊的脸，切地面高度慢动作——铜烛台已倒地、细烟在升，黑衣背影正奔向门。段末黑屏 0.5 秒，配金属撞击声。

**示例四｜单镜头狩猎张力（约 6.5 秒，1 镜）**
过肩，前景右侧是猎人剪影占三分之一，远处公鹿在晨雾浅河饮水，丁达尔光束斜穿过林间，河面高光闪烁。镜头不动，只用动作：举弓、拉弦、鹿受惊跃起涉水跑开。唯美里藏杀机，张力全在一个镜头内完成。

## 文件

- `references/technique-library.md`：12 条可迁移技法的适用条件、操作步骤、失败信号、变体。
- `templates/prompts.md`：可直接复制的提示词模板与占位符说明。
- `references/rhythm-and-sound.md`：节奏表、黑屏时长规则、声音四件套与逐段声音配方。
- `references/sources.md`：来源与致谢说明。
