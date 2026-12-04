---
name: craft-camera
description: 镜头：单一运镜与一镜到底。一个镜头只做一种主运镜，起止景别写清；需要空间连续时用一镜到底，用摄影机移动而不是剪辑改变景别。运镜放在 ctl.camera，提示词只写主体与动作。 用户在规划或制作 AI 视频时涉及镜头（运镜、推镜、拉镜、摇镜、跟拍、环绕、升降、航拍、一镜到底、长镜头、手持、固定镜头、焦段、景深）就使用；给出任务卡（输入素材 / 目标效果 / 技术约束 / 交付标准）、MOSS 画布配方、提示词模板、LibTV 优质画布范例和自动验收。
---

# craft-camera：镜头：单一运镜与一镜到底

版本 0.1.0 · 依赖 `craft-kit`（执行与验收引擎）· 来源：LibTV Batch4 赛事画布 749 个、生成 53,268 次的逐条标注，范例经 doubao-seed-2.1-lite 复核。

## 这个技能管什么

一个镜头只做一种主运镜，起止景别写清；需要空间连续时用一镜到底，用摄影机移动而不是剪辑改变景别。运镜放在 ctl.camera，提示词只写主体与动作。

## 数据告诉我们的

同档对比：写焦段与景深 +0.073、一镜到底 +0.063、环绕升降 +0.054（复核后真正写环绕运镜的步骤较少）；单写“推镜 / 手持”没有差别。

同档分位差 = 在“生成次数四分位”同一档内，用了该技法的作品与没用的作品，同一活动内点赞分位的平均差（控制“做得多的作品什么都用得多”）。这是相关，不是因果；先锋作者效应仍未控制。

| 技法 | 赛事画布 | 同档分位差 | A/B 轨迹中复核通过的范例 |
|---|---|---|---|
| 推拉 | 602 | -0.011 | 4 |
| 摇移跟 | 593 | +0.047 | — |
| 环绕升降 | 517 | +0.054 | 2 |
| 手持与稳定 | 656 | -0.003 | — |
| 一镜到底 | 309 | +0.063 | 4 |
| 焦段与景深 | 630 | +0.073 | 4 |
| 速度效果 | 332 | -0.017 | 4 |

## 规划时怎么用

1. 先判断这次请求落在哪张任务卡上（下面每张卡的“什么时候用”）。
2. 按卡的“输入素材”清点画布上已有的东西；缺的先补（通常是首帧、设定图或场景图）。
3. 用卡的画布配方建图：DirectorX 里运镜放 `ctl.camera`、光照放 `ctl.lighting`，提示词只写主体、动作和场景。
4. 按提示词模板写提示词，措辞尽量沿用模板和范例原文（数据里复用原话的作品更稳）。
5. 生成前给出价格并等用户批准；生成后按“交付标准”逐条验收，自动检查不过的项交给人看。

## 任务卡

### cam.single-move · 单一运镜镜头

**什么时候用**：一个 4–6 秒的镜头需要明确的推 / 拉 / 摇 / 移 / 跟 / 环绕 / 升降。

| 输入素材 | 类型 | 必需 | 说明 |
|---|---|---|---|
| 首帧关键帧 | image | 是 | 通常来自构图任务 |
| 运镜 | enum | 是 | push / pull / pan / tilt / truck / orbit / crane |
| 起止景别 | text | 是 | 如 全景 → 近景 |

**目标效果**

- 全程只有一种主运镜，方向、速度可读
- 起止景别与要求一致
- 无切镜、无变焦冒充推拉

**技术约束**

- MOSS 里运镜放 ctl.camera，Seedance 提示词只写主体、动作、场景（DirectorX 规则）
- 速度写成“缓慢匀速推近 / 前0.25秒快速甩镜后刹稳”这种可执行描述
- 推拉写清从哪个景别到哪个景别；环绕写方向与角度（约90°）
- Seedance 2.0 Fast，5 秒，720p，首帧模式

**交付标准**

- 交付：5 秒镜头（720p）
- 交付：运镜参数（类型、方向、起止景别）
- 自动验收 `no_cut`：切点数 = 0
- 自动验收 `flow_move`：全局光流判断运镜类型与方向一致
- 自动验收 `judge`：起止景别是否达到要求
- 人工验收：运动是否顺滑、有无抖动或速度突变

**画布配方**：MOSS `asset.image（首帧）→ gen.i2v（keyframe）+ ctl.camera（move, speed）+ asset.text（动作）`；LibTV 对应 video · image2video / singleImage2video（运镜预设或提示词写运镜）。费用约 ¥4.03 / 5 秒（Seedance 2.0 Fast 720p）。

**提示词模板**（花括号为参数）

```text
{subject}{action}。{scene_hint}
镜头：{move_desc}，从{start_size}到{end_size}，全程一个连续镜头，无剪辑。
```

**避免**：一个 5 秒镜头里写“推近然后环绕再拉远”；只写“运镜丰富 / 大片运镜”

**数据依据**：推拉（602 个赛事画布（80%），同档分位差 -0.011）；焦段与景深（630 个赛事画布（84%），同档分位差 +0.073）；环绕升降（517 个赛事画布（69%），同档分位差 +0.054）

**实测用例**：`python3 ../craft-kit/scripts/run.py --task cam.single-move`（先看计划与报价，加 `--execute` 才生成）

### cam.previs-reference-video · 参考视频控镜（three.js 灰模 → Seedance）

**什么时候用**：运镜必须精确（环绕角度、升降、甩镜、切点落帧），或提示词写运镜总是被模型忽略时；外部镜头库 137 个模板可直接选用。

| 输入素材 | 类型 | 必需 | 说明 |
|---|---|---|---|
| 灰模参考视频 | video | 是 | 镜头库模板的 pill clip，或自己用 three.js 写的运镜（http 链接） |
| 主体参考图 | image | 是 | 只取外观；真人脸需本人同意，Seedance 会拒收像真人的图 |
| 氛围图 | image | 否 | 只作氛围，不作布局；最多一张 |

**目标效果**

- 结果的摄影机路径、方向和速度变化跟随灰模
- 人物与场景按提示词重建：不出现胶囊、条纹、灰色粗模和锥形树
- 主体外观与参考图一致，动作自然不僵

**技术约束**

- 提示词五段：【Generation Goal】【Reference Asset Roles】【Subjects and Relationships】【Camera and Event Script】【Maintain Consistency】
- 保留锁定句原文：rebuild every wall…；No cone, sphere, plain box…；stripes are only a label；Never show a capsule
- 运镜段落用模板自己的数字（焦段、景别、角度、秒数），逐镜写起点、方向、到达、高度和感觉
- 每个镜头都要动摄影机，每个镜头 / 效果 ≥2 秒；不写画幅、时长、圆括号；写“There is no music”
- 先出低价草稿（480p 或 Fast），草稿对了再出正式版；Seedance 2.0 Fast 参考视频按“输入 + 输出秒数”计费

**交付标准**

- 交付：生成视频
- 交付：灰模与结果并排对照
- 自动验收 `no_cut`：单镜模板切点数 = 0
- 自动验收 `camera_follow`：结果与灰模的逐段全局水平运动相关系数 ≥ 0.5
- 自动验收 `judge`：无胶囊 / 灰模残留，运镜方向与灰模一致
- 人工验收：运镜是否顺、人物是否僵
- 人工验收：场景是否被重建成真实材质

**画布配方**：MOSS `asset.video（灰模）→ gen.t2v（ref_video）+ refs（主体图）+ asset.text（五段提示词）`；LibTV 对应 video · mixed2video（参考视频）；LibTV 3D 导演台截图进入下游是同一思路的图片版。费用约 约 ¥7.6 / 8 秒 21:9（Seedance 2.0 Fast，含 8 秒参考视频输入）。

**提示词模板**（花括号为参数）

```text
（五段式英文提示词，见 _src/pill_fox_CAM06.txt 与外部仓库 docs/prompt-anatomy.md）
```

**避免**：发送固定机位模板（仓库实测僵硬）；灰模里放有四肢的人偶；用详细的场景图当布局

**数据依据**：环绕升降（517 个赛事画布（69%），同档分位差 +0.054）；一镜到底（309 个赛事画布（41%），同档分位差 +0.063）

**实测用例**：`python3 ../craft-kit/scripts/run.py --task cam.previs-reference-video`（先看计划与报价，加 `--execute` 才生成）

### cam.oner · 一镜到底长镜头

**什么时候用**：要表现空间连续、跟随角色穿过多个区域，或者用摄影机移动完成景别变化（8–15 秒）。

| 输入素材 | 类型 | 必需 | 说明 |
|---|---|---|---|
| 场景参考 | image | 是 | 可多张，按路线顺序 |
| 角色参考 | image | 否 |  |
| 路线 | text | 是 | 摄影机从哪到哪，经过什么 |

**目标效果**

- 全片一个连续镜头，无剪辑
- 景别靠摄影机真实移动改变
- 路线上的空间关系连续

**技术约束**

- 提示词明确禁止：剪辑、正反打、插入特写、画面跳转、叠化、黑场、遮挡转场（范例原文）
- 写焦段视感（约28–32mm 电影广角）和摄影机速度变化
- 按时间写路线节点：0–4s 在哪、4–8s 到哪

**交付标准**

- 交付：8–15 秒视频
- 交付：路线图（时间 → 位置 → 景别）
- 自动验收 `no_cut`：切点数 = 0
- 自动验收 `judge`：路线节点是否依次出现
- 人工验收：有没有跳变或空间不合理

**画布配方**：MOSS `asset.image × N（路线上的场景）→ gen.t2v（refs）+ ctl.camera（track）`；LibTV 对应 video · mixed2video（多参考）。费用约 ¥8.06 / 10 秒。

**提示词模板**（花括号为参数）

```text
全片一个连续长镜头，总时长{dur}秒。禁止剪辑、正反打、插入特写、画面跳转、叠化、黑场及遮挡转场。使用约{focal}电影广角视感，以摄影机真实移动改变景别。
{route}
```

**避免**：时长超过模型单次上限还要求一镜到底

**数据依据**：一镜到底（309 个赛事画布（41%），同档分位差 +0.063）；速度效果（332 个赛事画布（44%），同档分位差 -0.017）

## 外部镜头库：参考视频控镜（Seedance + three.js 灰模）

来源：[sirioberati/ai-filmmaking-camera-control-seedance-2-5](https://github.com/sirioberati/ai-filmmaking-camera-control-seedance-2-5)（MIT，commit 602aa23，本地副本 `external/ai-filmmaking-camera-control-seedance-2-5/`）。137 个模板，每个模板一份 three.js 运镜代码、一段灰模参考视频（pill clip）、发送过的提示词和结果。完整清单见 `camera_library.json`。

**做法**：用 three.js 把运镜写成代码，渲染一段灰色粗模场景；人物换成带条纹、无四肢的胶囊，眼睛朝向处一个白点。把这段视频作为 Seedance 的 reference_video，再配角色参考图和提示词。模型照搬摄影机的位置、运动、景别和切点，人物和场景由提示词重建。这条路线补的正是 LibTV 数据里最弱的一块：数据中真正写环绕 / 升降运镜的步骤很少（复核后 5/24 属实），转场多靠剪辑硬切。

| 族 | 数量 |
|---|---|
| 运镜（CAM） | 48 |
| 景别与机位（ANG） | 36 |
| 物体镜头（OBJ） | 16 |
| 场景段落（SC） | 10 |
| 动作镜头（ACT） | 8 |
| 经典镜头（FAM） | 6 |
| 产品镜头（PRD） | 6 |
| 一镜到底（ONE） | 4 |
| 故事短片（STORY） | 2 |
| 叙事示范（SHOW） | 1 |

映射到本技能的技法（按名称与参数自动归类，可能一个模板多类）：机位角度 63，环绕升降 42，摇移跟 42，推拉 33，手持与稳定 20，打斗与特技 18，景别 14，匹配与遮挡 13，焦段与景深 12，速度效果 10，多镜头编号 6，一镜到底 3

对应任务卡见上文 `cam.previs-reference-video`。

常用模板（可直接发送、带运镜）：

- `ACT01-BulletTimeOrbit` Bullet-time orbit：Time stops for this one moment: we walk round it while the world hangs（28 mm, full shot with the block in it, world clock eased to ）
- `ACT02-Snorricam` Snorricam：We are strapped to them: they hold still and the world lurches; panic,（18 mm, 1.4 m arm off the chest, the rig rides the body's own）
- `ACT03-CrashZoomFight` Crash zoom and whip (fight)：That one landed: the zoom slams in on the hit and the whip throws us a（Handheld 35 mm two-shot; crash zoom 35 → 85 mm in 0.2 s as t）
- `ACT04-SprintDollyZoom` Sprint dolly zoom：They run and the world chases them: the far end looms closer the harde（Camera car leading the runner (5.2 m/s); 24 → 85 mm over 5.6）
- `ACT05-ParkourTrack` Parkour track：We run with them and see the whole body solve the obstacle: skill, spe（35 mm full shot side-on, a real tracking-vehicle move (track）
- `ACT06-HeroLowArc` Hero low arc：Here they come: bigger than life, and time bends round them.（21 mm, lens 0.45 m off the ground, medium-wide looking up ab）
- `ACT07-FightCoverage` Fight coverage：Who hits whom, in order: a wide for the geography, then closer as the （28 mm handheld master (real operator drift, handheld_drift_1）
- `ACT08-FallDrop` Fall drop：We go down with them: the floor comes up, and the one left standing to（35 → 28 mm; the camera falls 1.45 m to 0.24 m off the floor ）
- `CAM02-PanWith` Pan with：We are standing in the world, turning our head to follow someone.（Fixed position, 50 mm. A pan that holds the subject may run ）
- `CAM03-PushIn` Push in：Something is dawning on them. We lean in with the thought.（50 mm, MS to MCU over 4–8 s, about 0.15–0.4 m/s, eased, with）
- `CAM04-PullOutReveal` Pull out (reveal)：We discover where they are, and how small they are in it.（60 mm (a close-up nearer than 1.5 m distorts the face), CU t）
- `CAM05-DollyZoom` Dolly zoom：The ground shifts under them: dread, vertigo, a realisation that chang（Hold the subject's size while the focal length runs 32 → 90 ）
- `CAM06-Orbit` Orbit：Everything turns around this person: a standoff, a decision, a hero mo（35 mm, MS, 120° over 7 s (about 17°/s on average, peak near ）
- `CAM07-CraneUp` Crane up：Release: we rise above them and see what they are heading into.（28 mm, WS, rise 0 → 7 m over 6–8 s, eased; the head tilts do）
- `CAM08-CraneDown` Crane down (arrival)：We arrive in the world from above and come down to meet the person in （28 mm, from 10 m above to eye level over 6–8 s, eased in to ）
- `CAM09-SteadicamFollow` Steadicam follow：We go with them, into their world, sharing their point of view.（32 mm, MS from behind, 3–4 m back, lagging the subject by a ）
- `CAM10-SteadicamLead` Steadicam lead：They are coming at us: purpose, confrontation, a walk-and-talk.（40 mm, MS from the front, the operator walking backwards at ）
- `CAM11-TrackingSide` Tracking alongside：We travel with them as an equal; the world streams past behind.（50 mm, MS side-on, matched speed, leading the subject by hal）
- `CAM12-OTSPair` Over the shoulder (pair)：A conversation: whose turn it is, who holds the power.（75 mm both ways from about 3.5 m behind the shoulder (a long）
- `CAM13-WhipPan` Whip pan：Sudden attention: something pulls our eyes, or one thought snaps to an（50 mm, a 0.3–0.4 s swing between two held frames; the motion）
- `CAM14-Handheld` Handheld：We are there, unsteady with them: urgency, nerves, documentary truth.（40 mm, MCU, rotation shake mostly (0.3–3.5 Hz layered), smal）
- `CAM15-ChaseDrone` Chase drone：Speed and freedom: we fly with them.（28 mm, 18–22 m behind and 5–7 m above, matched speed, bankin）
- `CAM16-FPV` FPV drone：Raw speed, danger, a body moving fast through space.（16–20 mm, 2–3 m behind, under a metre above the subject, wea）
- `CAM19-TiltUp` Tilt up：We meet them from the ground up: boots, body, then the face.（Fixed low position 2 m out, 24 mm, the head tilts from the b）


## LibTV 优质画布范例

每条是一位创作者在画布上真实提交的一次生成：原文摘录、做法、来源作品与活动内点赞分位；完整提示词与素材路径见 `exemplars.json`，画布可在平台打开（链接在 json 的 platform 字段）。

**推拉**

- （4 条范例：原作者的提示词原文与作品名未随公开版发布；结构化要点见 exemplars.json 的 recipe 字段。 / 4 exemplar quotes from other creators are omitted in the public build.）

**焦段与景深**

- （4 条范例：原作者的提示词原文与作品名未随公开版发布；结构化要点见 exemplars.json 的 recipe 字段。 / 4 exemplar quotes from other creators are omitted in the public build.）

**环绕升降**

- （2 条范例：原作者的提示词原文与作品名未随公开版发布；结构化要点见 exemplars.json 的 recipe 字段。 / 2 exemplar quotes from other creators are omitted in the public build.）

**一镜到底**

- （4 条范例：原作者的提示词原文与作品名未随公开版发布；结构化要点见 exemplars.json 的 recipe 字段。 / 4 exemplar quotes from other creators are omitted in the public build.）

**速度效果**

- （4 条范例：原作者的提示词原文与作品名未随公开版发布；结构化要点见 exemplars.json 的 recipe 字段。 / 4 exemplar quotes from other creators are omitted in the public build.）

## 限制

- 统计口径是点赞分位，不是获奖或专家评分；技法与表现的关系是相关。
- 关键词标注先按规则召回，再由 LLM 复核范例；规则命中的计数里仍有顺带提及的噪声（转场、环绕升降尤其明显）。
- 实测只覆盖每个维度一个用例（见 `tests.md`），自动验收阈值是首轮经验值。
