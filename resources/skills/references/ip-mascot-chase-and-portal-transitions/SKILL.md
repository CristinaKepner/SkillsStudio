---
name: ip-mascot-chase-and-portal-transitions
description: "用于制作品牌IP或吉祥物的“误打误撞环球冒险”类AI短片：用反差喜感特写引爆冲突，用多机位组合拍出追逐，再用画框破界、穿云拉远等大尺度转场切换地域和画风，并配双语章节标题。当用户说“做个吉祥物环游世界的短片”“IP冒险追逐剧情”“想要丝滑的跨地域转场”“画中画穿越转场”“参赛用AI品牌动画”时使用。"
---

# 品牌IP环球冒险：反差特写引爆追逐 + 画框破界/穿云转场换地图

这是一个品牌吉祥物（雪王）环球冒险短片的精选片段：先用“狮子鼻尖沾奶油”的反差特写制造笑点，再用多景别、多机位的追逐把冲突推高，最后靠“推进画框”和“穿云拉远”两种大尺度转场，在不同地域和画风之间顺滑切换，靠节奏与转场设计撑起叙事。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 品牌IP或吉祥物的剧情广告、AI视频赛事作品
- 需要在多个地点或篇章之间切换的旅行类、冒险类叙事
- 想用喜剧冲突加追逐提高完播率的短片
- 需要在写实、油画、卡通等不同画风之间转场的作品

## Inputs

- IP角色参考图（多角度、表情）和外观关键词
- 3~4个目标地域或篇章名（含中英文名）
- 每个地域的标志性生物、地标或元素
- 品牌道具（用来制造反差笑点）
- 目标时长与画幅（默认16:9）
- 配乐风格偏好

## Workflow

1. 锁定角色：从参考图中提炼一段不超过30词的固定角色描述，后续所有提示词都原样复用。
2. 篇章链：为每个地域写“闯祸 → 冲突 → 逃跑 → 被甩出/误入 → 下一地”的因果句，保证篇章之间的因果接力。
3. 钩子镜头：每章第一镜用反差特写模板（当地主体加IP道具），第二镜用过肩揭示模板。
4. 追逐分镜：按六机位顺序（贴地、侧跟前景、POV、反应特写、正面迎镜、仰拍甩飞）输出镜头表，单镜1~3.5秒。
5. 转场选型：在画框破界、穿云拉远、甩飞上天中选一种，生成首帧和尾帧关键图。
6. 关键帧出图：开启角色一致性或主体参考，每镜出2~4张备选。
7. 图生视频：运镜写在提示词最前面，转场镜头用首尾帧模式；每镜抽卡并挑选动作最夸张、角色最稳定的版本。
8. 剪辑：卡音乐重拍，在大转场前插入一个不到1秒的表情特写；章节空镜叠加统一样式的双语标题，并跨到下一镜淡出。
9. 声音与成片：补拟音，统一调色，超分导出。

## Techniques

- **反差喜感特写做冲突引爆点**：1）选一个严肃或强大的写实主体（猛兽、大人物、巨物）；2）在它身上放一个属于品牌IP的可笑道具（奶油、贴纸、帽子）；3）先给1~2秒正面极近特写，让主体一脸茫然；4）立刻切中景，揭示IP角色是肇事者，同时让主体爆发（吼叫、起身），冲突当场成立。（见镜头 1, 2）
- **六种机位拼出追逐节奏**：追逐段按以下顺序组织镜头：贴地低角度拍脚步扬尘 → 侧向高速横移，前景放植物做虚化 → 主角主观POV，画面下沿露出角色标志物（披风、权杖）→ 主角惊恐反应特写 → 正面迎镜后退跟拍加手持颠簸 → 大仰角被甩飞。每镜1~3.5秒，同一段运动可以在一次生成里串联2~3种机位。（见镜头 4, 5, 6, 7）
- **画框破界推进转场**：1）先生成目标场景的油画版本，放进金色雕花画框，作为首帧；2）用图生视频做推进运镜，提示词写明镜头穿过画框边缘、画作变成活的世界；3）进入画中后保持油画笔触风格，让画风变化本身成为篇章标记。也可以把画框换成明信片、地图、屏幕、窗户。（见镜头 8）
- **穿云极速拉远做地域跳转**：在A地结尾，让角色进入云海，镜头快速后撤，让云层掠过镜头形成遮挡；下一镜从高空俯瞰B地开场（可以是夜景）。云层遮挡相当于自然擦除，可以掩盖画风和光线的突变。（见镜头 10, 11）
- **空镜大远景加双语章节标题**：每到一个新地域，给一个角色很小、环境很大的空镜，叠加亮黄色“英文衬线大写 + 中文粗体”地名标题；标题跨到下一镜后再淡出，让篇章过渡有连续感。（见镜头 3, 4, 11）
- **0.8秒表情特写做情绪重音**：在一次大转场前插入一个不到1秒的IP角色面部极近特写，表情和上一镜相反（笑→委屈），给转场提供动机，也让观众记住角色的脸。（见镜头 9, 5）
- **镜头内场景演变**：在一个5秒左右的长生成镜头里让环境逐渐变化（沙漠→雨林），落在大远景时打上标题，不用硬切就完成了换地图。（见镜头 3）

## Structure of the reference

- Format: 16:9（2560x1440，30fps）, 26.8 s, 11 shots — 快节奏，约24.6刀/分钟（三段共26.8秒、11个镜头）。0.8秒的反应特写和5秒以上的长段运动镜头交替出现，追逐段落切得最密。
- Hook: 开场是一个极近的正面特写：一只写实狮子直视镜头，鼻尖上顶着一坨白色软冰淇淋。写实猛兽和可笑道具放在一起形成反差，观众马上会想知道这坨奶油从哪来、狮子会不会发怒。1.6秒后切到中景，狮子张嘴怒吼，前景是举着冰淇淋权杖的雪王，冲突当场成立。
- Beats: 反差特写（狮子鼻尖奶油）→ 揭示肇事者（雪王与怒狮同框） → 冲突爆发 → 长镜头追逐：雪王被大象驮着逃跑，追逐中场景从沙漠变成雨林 → 章节落版：大远景雨林小径，叠加双语地名标题“THE TROPICAL RAINFOREST 热带雨林” → 追逐升级：地面低角度踏土 → 侧跟（带前景虚化）→ 雪王主观POV穿林 → 惊恐反应 → 正面迎镜颠簸 → 喜剧收尾：雪王被甩飞上天，冰淇淋脱手（为下一篇章留扣子） → 【中段略】 → 油画画框中的雪王坐魔毯 → 镜头推进破框，进入画中世界（欧洲湖畔小镇） → 表情节拍：笑 → 撇嘴 → 委屈特写 → 穿云极速拉远转场 → 落地夜景重庆，叠加地名标题“CHONG QING 山城重庆”

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 17.0–18.6 | ECU | 静止，或极轻微推近 | open | 用反差笑点做钩子，同时交代冲突的起因（奶油） |
| 2 | 18.6–20.4 | MS/WS | 静止，略带推近 | cut | 揭示肇事者，用写实猛兽对比卡通玩偶的体型差，引爆冲突 |
| 3 | 20.4–25.7 | WS → MS → EWS | 先侧向跟拍，再转为正面后退跟拍，最后静止大远景（疑为多段拼接或生成时的连续变化） | cut | 在一个镜头内完成地域转换（沙漠→雨林），并用落版标题开启新章节 |
| 4 | 26.5–30.1 | CU → MS → POV | 贴地跟拍 → 侧向高速横移（带前景植物虚化）→ POV前冲穿林，伴有颠簸 | cut（标题从上一镜延续，形成跨镜叠加） | 在一个镜头里连续变换三种机位，制造速度感和身临其境的颠簸感 |
| 5 | 30.1–32.0 | MCU | 轻微晃动跟拍 | cut | 给主角一个反应镜头，让观众感受到它的情绪，同时加强喜剧效果 |
| 6 | 32.0–34.7 | WS | 后退跟拍，模拟手持颠簸 | cut | 把追逐推到最高点，为下一镜“被甩飞”蓄力 |
| 7 | 34.7–35.8 | WS | 静止或轻微上摇 | cut | 给出喜剧落点，同时用天空作为通往下一篇章的出口 |
| 8 | 63.0–66.6 | MS → WS | 推进穿过画框（破界），随后缓慢平移或悬停 | cut（推测前接博物馆/画廊场景） | 用“画框破界”把画中画变成真实场景，同时完成画风和地域的跨越 |
| 9 | 66.6–67.4 | ECU | 静止，或快速推近 | cut | 0.8秒的情绪重音，说明它想家或不情愿，推动下一次转场 |
| 10 | 67.4–69.8 | WS → EWS | 快速拉远并穿过云层（极速拉远转场） | cut | 用云层遮挡完成大尺度空间跳转，并把画风从油画拉回写实 |
| 11 | 69.8–71.8 | WS | 缓慢推近或悬停 | cut（云层衔接后的落地镜头） | 落地到新的地域，用章节标题完成篇章切换 |

## Prompt templates

### 反差特写钩子

```text
Extreme close-up of a photorealistic {local_creature} staring straight into the camera, a {brand_prop} comically stuck on its {body_part}, puzzled expression, {light_condition} side light, detailed texture, shallow depth of field, cinematic 16:9
```

### 过肩揭示冲突

```text
Over-the-shoulder shot from behind {mascot_description}, facing a huge {local_creature} that {angry_action} with {brand_prop} smeared on it, {location_environment}, {light_condition}, stylized 3D character meets photorealistic world
```

### 追逐-侧跟带前景

```text
Fast lateral tracking shot past blurred foreground {foreground_foliage}, {mount_creature} running at full speed carrying {mascot_description} on its back, {location_environment}, motion blur, dappled {light_condition}
```

### 追逐-主观POV

```text
First-person POV from {mascot_name} riding on {mount_creature}, its {signature_items} visible at the bottom of frame, rushing forward through {obstacles}, strong handheld shake, motion blur
```

### 甩飞收尾

```text
Low-angle shot looking up at a bright sky with fluffy clouds, {mascot_description} tumbling through the air, its {signature_prop} flying away separately, comedic moment
```

### 画框破界转场

```text
Start on a {art_style} painting in an ornate {frame_type} frame showing {mascot_description} {action_in_painting}; the camera pushes in through the frame edge and the painting comes alive as a {art_style} world of {destination_landscape}, continuous camera move
```

### 穿云拉远转场

```text
{mascot_description} on {vehicle} soaring through a sea of {time_of_day} clouds, camera rapidly pulling back and flying through cloud layers that sweep across the lens, {terrain_below} far below
```

### 落地章节空镜

```text
Wide establishing shot of {destination_landscape} at {time_of_day}, {mascot_description} small in frame {arrival_action}, generous empty space in {title_area} for a bilingual title
```

## QA checklist

- 第一镜是否在1.6秒内同时呈现“写实主体加可笑道具”的反差？
- 揭示镜是否让IP角色和冲突对象同框，并体现明显体型差？
- 追逐段是否至少用了4种不同机位，其中包含POV和正面迎镜？
- 每个篇章之间是否有因果衔接（被甩飞或误入），而不是硬跳？
- 大转场是否有遮挡或连续运镜（画框边缘、云层），画风突变是否被掩盖？
- IP角色在所有镜头中的颜色、道具、比例是否一致？
- 章节标题样式是否统一（颜色、字体组合、位置），并放在空镜里？
- 反应特写是否短于2秒，且表情与前后镜形成反差？
- 整体平均镜头时长是否约2~3秒，追逐段是否更密？

## Pitfalls

- 角色漂移：长运动镜头里IP角色的脸或道具容易变形，需要主体参考加短镜头，多抽卡挑选。
- 画框破界常常生成为“画框整体放大”，而不是穿过画框，需在提示词里写明 camera passes through the frame edge，或改用首尾帧。
- 动物写实度和角色玩具感混用时光线不统一，需在提示词中统一光源方向和色温。
- 追逐镜头动作太温和会失去喜剧感，要用夸张词（violently bouncing、flung into the air）。
- 标题压在主体或复杂纹理上会看不清，应留出空镜区域再加字。
- 篇章过多会导致每章钩子被压缩，建议3~4章。
- 不要直接用真实品牌IP或真人做主体，除非有授权。

## Likely tools

可灵 Kling（图生视频/首尾帧）, 即梦 Jimeng / Seedance, 海螺 Hailuo 或 Vidu（主体参考保持IP一致）, Midjourney 或即梦图片（关键帧、油画画框图）, 剪映/CapCut 或 Premiere（剪辑、字幕、配乐）, Topaz 或其他超分工具（放大到2560x1440） — 推测流程：先确定雪王IP的3D参考图，用主体参考或角色一致性功能生成各场景关键帧（狮子特写、骑象、油画画框、重庆夜景）→ 逐镜做图生视频，运镜写进提示词（破框推进、POV、拉远穿云）；转场镜头可能用首尾帧控制（画框首帧 → 画中世界尾帧）→ 在剪辑软件里按音乐节拍剪接，加黄色双语章节标题，加音效 → 超分导出2K。 (confidence: low)

## Open questions

- 听不到音频：配乐类型、是否有旁白、拟音的具体做法都是推测。
- 具体使用的生成模型和是否用首尾帧，无法从画面确定。
- 镜头3中沙漠到雨林是单次生成内的演变，还是多段拼接后被检测为一个镜头，无法确定。
- 镜头4中三种机位（贴地、侧跟、POV）可能是快速剪接而检测器未分开，实际镜头数可能更多。
- 镜头8之前是否有博物馆或画廊铺垫（画框从何而来），不在所选片段内。
- 2560x1440是原生生成还是超分得到，未知。
- 片段之间被省略的中段（36~63秒）内容不明，篇章因果链只能部分推断。
