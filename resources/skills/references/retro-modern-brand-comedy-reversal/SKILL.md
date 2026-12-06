---
name: retro-modern-brand-comedy-reversal
description: "该技能把品牌或产品做成“古今反差”的AI短剧广告：用特效让现代门店在古风场景中凭空出现，再用道具前景焦点转移、正面特写表情反转、景别递进的快切制造喜剧节奏。当用户说“做个古风品牌广告”“穿越题材的产品短片”“AI赛事广告片”“让古人喝/用我的产品”“品牌吉祥物和古装角色互动”时使用。"
---

# 古今反差品牌喜剧：古风空镜变出现代门店 + 特写情绪反转

一支古风×现代茶饮品牌的AI喜剧广告：开场用粉色光效与烟雾在古街凭空变出品牌门店，中段用道具前景焦点转移交代递饮料，再用正面特写把古装少女从忧郁到惊喜的表情反转放大，最后靠微表情特写与动作特写快速交替制造喜剧节奏。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要为现代消费品做有反差感的AI广告或比赛作品
- 品牌有吉祥物或IP，想让它当角色参与剧情
- 想用“品尝或使用后表情反转”来表现产品效果
- 需要强钩子开场：场景里凭空变出门店或产品

## Inputs

- 品牌名、产品及包装外观参考图
- 品牌吉祥物或IP参考图（可选）
- 古风或历史场景设定（朝代、地点、时间段）
- 主角人设和她的情绪困境
- 目标时长和画幅

## Workflow

1. 明确反差组合：{时代场景} × {现代品牌}，写一句话梗概：主角为什么忧郁，产品怎么让她反转
2. 生成并锁定角色参考：主角、吉祥物、产品包装，后续所有镜头都引用这些参考
3. 开场：生成同机位的空镜首帧和门店出现尾帧，用首尾帧视频加烟雾光效推镜，最后落在吉祥物惊讶脸
4. 交互段：吉祥物递产品MCU → 产品前景加焦点转移带出忧郁主角 → 手部交接CU
5. 反转段：情绪低点MS → 正面居中MCU，品尝后三段表情变化（约3秒）
6. 高潮段：分享或耳语MS → 得意MS → 当众宣言加群众反应 → IP 0.5秒反应 → 微表情CU → 动作CU悬念
7. 剪辑：开场长镜头，中段1.5秒左右，高潮0.5–0.8秒；全片统一调色
8. 声音：变身音效、喜剧BGM、对白，在反转点加重音

## Techniques

- **古今反差的品牌“凭空出现”开场**：1）先生成一张无人的古风夜景空镜做起始帧；2）再生成同一机位的品牌门店图（古风屋檐+现代招牌+菜单灯箱+霓虹描边）做尾帧；3）用首尾帧图生视频，提示词写明粉色烟雾和光效升起、门店浮现、镜头推进；4）接一段推到吉祥物脸的镜头，或直接在同一生成里推进。反差来自“古代场景容器+现代品牌内容”。（见镜头 1）
- **单镜头正面特写的情绪反转**：正面居中的MCU，提示词按时间写出表情三段：皱眉/忧郁 → 品尝后瞪眼鼓腮 → 咧嘴惊喜；时长给到3秒左右，让变化完整。前面先放一个情绪低点的镜头（低头愁苦）做对比。（见镜头 6, 7）
- **道具前景+焦点转移交代交互**：把产品放在前景并保持清晰，接受者在背景；用焦点转移把注意力从产品移到人脸，一个镜头里交代“递出”和“对方的反应”。后面接手部交接的动作特写来闭合这个动作。（见镜头 4, 5）
- **景别递进的喜剧快切**：高潮段按“反应MS → 吉祥物0.5秒反应 → 主角微表情CU 0.6秒 → 手部动作CU”来剪，镜头时长压到0.5–0.8秒，让表情和动作交替出现，形成“憋笑—出手”的喜剧节拍。（见镜头 10, 11, 12, 13）
- **品牌IP实体化成角色**：把品牌吉祥物做成穿古装的充气人偶，让它参与对戏（俏皮递饮料、眨眼回应）；全片用同一张参考图锁定外形，杯身印花也保持一致，品牌露出就会很自然。（见镜头 2, 3, 11, 13）
- **群众反应放大笑点**：背景安排侍女、路人一起看主角并发笑，让个人的夸张反应变成群体喜剧场面，提高画面密度和代入感。（见镜头 4, 9, 10）

## Structure of the reference

- Format: 16:9, 21.94 s, 13 shots — 所选片段共13个镜头，约35.5刀/分钟（全片平均24.6刀/分钟）。开场一个5.7秒长镜头慢慢铺陈，中段1.4–1.8秒的中速剪辑，高潮处压缩到0.5–0.8秒的快切，节奏明显加速。
- Hook: 0–3秒：夜色古街空镜，青石板、灯笼、无人，安静古典；随即粉色霓虹光晕和烟雾涌出，一间挂着现代品牌招牌、带菜单灯箱的门店在古建筑里凭空出现，镜头再推到吉祥物的惊讶大脸。古代场景里出现现代门店，这种视觉反差在前3秒就抓住了注意力。
- Beats: 钩子：古风夜景空镜 → 特效变出现代品牌门店 → 吉祥物惊讶脸（古今反差确立） → 交互：吉祥物俏皮持饮料 → 道具前景+焦点转移带出忧郁的古装女主 → 递杯动作特写 → 转折：女主低头看杯子仍然愁眉 → 正面特写吸一口后瞪眼鼓腮，表情反转为惊喜 → 高潮：与闺蜜咬耳朵 → 得意捧杯 → 当众宣言、群众笑 → 吉祥物眨眼 → 女主抿嘴坏笑 → 手部动作特写埋下下一笑点

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–5.7 | WS→MS→CU（单镜头内景别连续收紧） | 缓慢推进，配合特效生成后继续推到吉祥物面部 | open | 钩子，用特效凭空变出门店确立古今反差，并引出品牌IP吉祥物 |
| 2 | 39.9–40.5 | MCU | 静止 | cut | 交代交互双方：吉祥物主动示好 |
| 3 | 40.5–42.0 | CU | 静止或极轻微推近 | cut | 产品特写结合吉祥物的拟人化动作，强化产品存在感 |
| 4 | 42.0–43.5 | MS（前景道具CU） | 静止，焦点从前景杯子转移到背景女主（焦点转移） | cut | 用道具前景+焦点转移交代递饮料动作，同时引出女主的忧郁状态 |
| 5 | 43.5–45.3 | CU（插入） | 静止 | cut | 动作特写完成交接，让产品在画面中再出现一次 |
| 6 | 45.3–46.2 | MS | 静止 | cut | 把忧郁情绪压到最低点，为反转蓄力 |
| 7 | 46.2–49.5 | MCU | 静止（正面居中构图） | cut | 情绪反转的核心镜头：单镜头内从忧郁到惊喜，同时完成产品功效的表达 |
| 8 | 49.5–51.3 | MS | 静止 | cut | 把个人惊喜转成社交分享，引出喜剧互动 |
| 9 | 51.3–53.1 | MS | 静止 | cut | 展示得意的状态和群众视线，铺垫当众宣言 |
| 10 | 53.1–53.9 | MS | 静止 | cut | 喜剧高点：当众夸张宣言，群众反应放大笑点 |
| 11 | 53.9–54.4 | MCU | 静止 | cut | 0.5秒的反应镜头，给出品牌IP的回应节拍 |
| 12 | 54.4–55.0 | CU | 静止 | cut | 微表情特写，预示下一个动作，把笑点埋下 |
| 13 | 55.0–56.2 | CU（动作插入） | 静止 | cut | 微表情特写接动作特写，把喜剧悬念推到下一拍 |

## Prompt templates

### 开场·空镜首帧

```text
Cinematic {time_of_day} shot of an empty {historical_setting} street with {architecture_details} and glowing lanterns, wet stone pavement, symmetrical composition, moody {color_tone}, photoreal, {aspect}
```

### 开场·门店出现视频

```text
Same camera angle, {accent_color} magical glow and thick {accent_color} smoke rise from the ground, a modern {brand} storefront with {signboard_color} signboard and illuminated menu lightbox materializes inside a traditional {historical_building}, outlined in {accent_color} neon; slow push-in ending on a close-up of {mascot_description} with a surprised open mouth
```

### 道具前景焦点转移

```text
Foreground: {giver_hands} offering a {product} with visible branded print, sharp focus; background: {protagonist_description} looking {initial_emotion}, onlookers behind; rack focus from product to her face, {lighting}, {historical_setting}
```

### 正面特写表情反转

```text
Frontal centered medium close-up of {protagonist_description} {using_action} {product}; she begins {initial_emotion}, then her eyes widen dramatically and cheeks puff, ending in an exaggerated delighted grin; {historical_setting} blurred behind, {lighting}, comedic, photoreal
```

### 微表情+动作特写对

```text
A) Close-up of {protagonist_description}, eyes lowered, lips pressed into a mischievous suppressed smile. B) High-angle close-up insert of her hand {sly_action} toward {target_object}, comedic anticipation, {lighting}
```

## QA checklist

- 前3秒内是否出现了“古代场景里冒出现代品牌”的视觉反差
- 门店、吉祥物、产品包装在所有镜头中外观是否一致
- 是否有一个镜头用前景道具加焦点转移交代交互
- 反转镜头是否为正面居中构图，三段表情变化是否完整、清楚、够夸张
- 情绪低点镜头是否放在反转镜头之前
- 高潮段是否有0.5–0.8秒的快切，且微表情CU和动作CU交替出现
- 全片调色是否统一，开场夜景霓虹与正片黄昏暖调的切换是否有过渡逻辑

## Pitfalls

- 一次生成里表情变化太弱或太快：要写明时间顺序并给够时长，必要时多抽几次
- 吉祥物或产品在不同镜头里变形走样：一定要用参考图锁定，杯身印花容易乱码
- 门店出现的特效太突兀或只是硬切：建议用首尾帧加烟雾遮挡来过渡
- 快切镜头信息量太大：每个短镜头只放一个表情或一个动作
- 古装细节和现代元素混乱，削弱反差：古代场景要纯，现代元素只集中在品牌本身
- 不要用真实明星的形象做主角

## Likely tools

可灵 Kling（图生视频/首尾帧）, 即梦 Jimeng / Seedance, Midjourney 或即梦图片生成（关键帧）, 剪映 / CapCut（剪辑配音） — 推测流程：先用文生图或图生图做关键帧，用吉祥物和女主的参考图保持角色一致；开场用首尾帧图生视频实现门店“凭空出现”；其余镜头逐个图生视频，表情变化靠提示词驱动；最后在剪映里粗剪、加音效、BGM和配音。 (confidence: low)

## Open questions

- 无法听到音频：对白内容、旁白、BGM和音效均为推测
- 镜头13女主手中的小物件是什么、她的意图是什么（戳充气人偶？付钱？）无法从关键帧确定
- 镜头4是真正的焦点转移还是静态浅景深，只有一帧，无法完全确认
- 开场门店出现是单次首尾帧生成，还是多段拼接加后期特效合成，不确定
- 具体用了哪个生成模型、是否用了角色一致性或参考功能，帖子没有说明
- 作品是否有字幕或品牌结尾板，所选片段之外的部分未覆盖
