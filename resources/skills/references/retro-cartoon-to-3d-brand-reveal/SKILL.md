---
name: retro-cartoon-to-3d-brand-reveal
description: "Builds a short film in 1930s black-and-white rubber hose cartoon style with bilingual silent-film intertitles, ending in a hard cut where the hero's signature prop turns into a photorealistic glowing 3D close-up. Use when the user asks for a vintage cartoon brand film, a 复古橡皮管动画, 默片字幕卡, 2D转3D跨次元转场, mascot hero reveal, or a competition piece about brand IP."
---

# 复古橡皮管动画×默片字幕卡×跨次元品牌高光转场

用1930年代黑白橡皮管动画和双语默片字幕卡交替讲一个小城日常，在高潮处让品牌吉祥物的标志道具从手绘平面突然变成三维写实金光特写，靠风格反差完成品牌露出。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 品牌吉祥物或IP需要一个有反差感的高光露出
- 参赛短片需要强风格统一和一个记忆点转场
- 想用默片字幕卡代替旁白、做双语叙事
- 复古怀旧题材的产品广告

## Inputs

- 主角（吉祥物/角色）描述与参考图
- 标志道具或产品
- 3–5幕剧情梗概与对应字幕文案（中英）
- 目标时长与画幅

## Workflow

1. 拆剧情：每幕一句字幕卡和1–2个动画镜头，最后一幕留给主角和道具
2. 锁风格前缀：1930s rubber hose cartoon, black and white, ink lines, film grain, vignette
3. 生成角色设定图（主角+配角）和带拟人眼睛的场景关键帧
4. 逐镜图生视频，动作写成A→B→C连续变化
5. 主角镜头：极特写→拉远揭示群像→举起道具
6. 生成道具的写实发光特写，背景为同场景去饱和虚化
7. 制作双语字幕卡（暗角黑底，衬线英文加中文）
8. 剪辑：硬切为主，字幕卡约1.5秒，统一加颗粒；配复古爵士乐，转场处加音效

## Techniques

- **跨次元风格跳切（2D手绘→3D写实）**：1. 全片锁定一种低保真复古风格（黑白手绘）；2. 高潮让角色举起关键道具；3. 下一镜直接硬切成同一道具的三维写实特写，只给它上颜色（金色）并加发光和螺旋光带；4. 背景保留去饱和的同一场景，维持空间连续感（见镜头 6, 7）
- **默片双语字幕卡叙事**：用暗角黑底加衬线字的字幕卡替代旁白，每张1.5秒左右。英文主标题配中文副标题，每张一句话交代下个场景，同时充当节奏停顿和章节分隔（见镜头 2, 4）
- **单镜头情绪三连翻转**：在一个4–5秒的视频生成里写清楚 A→B→C 三个夸张表情和动作（愤怒干活→抛工具欢呼→坐下吃饭），利用橡皮管动画的弹性表演，一个镜头完成一个小故事（见镜头 5）
- **拟人化环境物件统一世界观**：给路灯、塔吊等背景物件加上卡通大眼睛，在多个镜头中重复出现，让AI生成的不同镜头看起来属于同一个世界（见镜头 1, 5）
- **特写拉远揭示群像**：从品牌角色面部极特写（鼓腮喝饮料）开始，拉远露出前面出场过的所有配角围观，把散落的支线汇聚到主角身上（见镜头 6）

## Structure of the reference

- Format: 16:9, 21.5 s, 7 shots — 中快节奏：所选片段21.5秒共7个镜头，约19.5次切/分钟（全片实测24.08次切/分钟）；字幕卡约1.5–1.7秒，动画镜头2–6秒，长镜头内部靠动作变化推进
- Hook: 开场第一帧就是完整的复古黑白卡通街景：咖啡馆、老爷车，路灯和塔吊长着眼睛。观众一眼能认出“老式迪士尼/弗莱舍”画风，又能看出这是AI生成。约2秒后切入默片式双语字幕卡，“默片叙事”的规则就此立住。
- Beats: 铺垫：复古卡通街景全景 → 双语字幕卡交代情节 → 绅士喝咖啡的人物中景 → 转折：字幕卡“午餐时间”→ 工人怒气冲冲干活 → 扔掉工具欢呼 → 坐下吃三明治（一个长镜头里三段情绪翻转） → 高潮：品牌吉祥物喝饮料的特写拉开 → 群像围观 → 吉祥物高举冰淇淋权杖 → 收束/升华：权杖切成三维写实金色发光特写，黑白手绘世界被写实光效打破

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–2.2 | WS | 缓慢推近（推测） | open | 建立世界观与画风，交代咖啡馆和工地两个场景元素，为后面埋伏笔 |
| 2 | 2.2–3.8 | 字幕卡 | 静止，带胶片闪烁 | 硬切 | 用默片语法替代旁白交代剧情，同时制造节奏停顿 |
| 3 | 3.8–6.4 | MS | 静止或轻微推近 | 硬切 | 兑现字幕卡的内容，用夸张表情制造喜剧张力 |
| 4 | 33.2–34.7 | 字幕卡 | 静止，胶片闪烁 | 硬切 | 章节转折，从工作切到休息 |
| 5 | 34.7–39.5 | MS→WS | 基本静止，人物大动作驱动画面 | 硬切 | 一个镜头里完成怒→喜→满足三段情绪翻转，体现橡皮管动画的弹性夸张表演 |
| 6 | 46.3–52.1 | ECU→MS | 拉远（从面部特写拉到群像） | 硬切 | 品牌角色登场，把前面所有配角汇聚成群像，形成高潮 |
| 7 | 52.1–54.8 | CU | 缓推+环绕光带 | 硬切（风格跳切，跨次元） | 从二维手绘跳到三维写实，形成视觉爆点，把产品/品牌符号神圣化 |

## Prompt templates

### 复古动画关键帧

```text
1930s rubber hose cartoon style, black and white, {shot_size} of {characters} {action} at {location}, {anthropomorphic_props} with big cartoon eyes in background, hand-drawn ink lines, exaggerated expressions, film grain, soft vignette, 16:9
```

### 情绪翻转动作视频

```text
{characters} first {emotion_a_action}, then {emotion_b_action}, finally {emotion_c_action}; bouncy rubber hose animation, squash and stretch, static camera, black and white cartoon, film grain
```

### 默片字幕卡

```text
silent film intertitle card, dark charcoal background with heavy vignette, film grain and scratches, centered cream serif text '{english_line}', smaller Chinese text '{chinese_line}' below, subtle flicker
```

### 主角特写拉远

```text
black and white rubber hose cartoon, extreme close-up of {mascot} {signature_action}, camera pulls back to reveal {supporting_characters} gathered around on {street}, ending with {mascot} raising {signature_prop} proudly, film grain
```

### 跨次元写实道具特写

```text
photorealistic 3D close-up of {signature_prop} rendered in {material}, glowing {accent_color} aura, spiraling light trails and particles orbiting, shallow depth of field, blurred desaturated black-and-white {location} background, cinematic slow push in
```

## QA checklist

- 动画镜头是否全部为统一的黑白橡皮管风格，线稿和颗粒一致
- 主角和配角在不同镜头中外形是否一致
- 字幕卡是否中英双语，字体、底色、时长统一
- 至少有一个镜头在内部完成明显的情绪或动作翻转
- 写实镜头是否只有主体带颜色，背景保持去饱和且与前一镜场景呼应
- 2D到3D是否为硬切，形成明确的视觉跳跃
- 是否标注AI生成（赛事要求）

## Pitfalls

- 图生视频容易把黑白画面染上颜色，或让角色变形，需要在提示词里重复强调black and white并做筛选
- 写实镜头背景如果是彩色，会削弱金色主体的爆点
- 字幕卡太多太长会拖节奏，一般每张不超过2秒
- 橡皮管风格易混入现代日漫画风，避免使用anime类词汇
- 直接模仿受版权保护的经典卡通角色有侵权风险，应原创角色

## Likely tools

Midjourney 或其他图像模型（复古橡皮管风关键帧）, 可灵/即梦/海螺等图生视频模型, 剪映/CapCut 或 AE（字幕卡、胶片颗粒） — 先用统一风格提示词生成黑白橡皮管风关键帧（含角色设定图，保证吉祥物和配角一致），再逐张图生视频。字幕卡在剪辑软件里用模板加颗粒做。写实冰淇淋权杖单独用写实提示词生成图，再图生视频加光效（也可能后期叠加粒子）。最后统一配复古爵士乐。画面上有“AI生成”水印，符合赛事标注要求 (confidence: medium)

## Open questions

- 无法听到音频，配乐类型和音效均为推测
- 具体生成模型未知，写实光带是生成的还是后期叠加无法确定
- 镜头1、3是否有轻微推镜仅凭单帧难以判断
- 只看到所选片段，未看到中段剧情如何过渡到吉祥物登场
- 镜头6从特写到群像是一次生成的连续拉远，还是两段拼接，无法确定
