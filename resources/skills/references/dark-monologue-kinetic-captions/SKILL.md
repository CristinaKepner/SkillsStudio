---
name: dark-monologue-kinetic-captions
description: "将一段短独白或观点口播包装成暗光直视镜头、侧边重音同步关键词字幕、黑场收尾的竖版短视频。当用户说“做一条励志口播”“深夜感真心话视频”“像那种暗光说话+字幕弹出的爆款”“给我的口播加动态字幕包装”“复刻 motivational monologue 风格”时使用；适用于真人拍摄或AI数字人口播。"
---

# 暗光口播 + 重音同步动态字幕（励志独白包装）

单机位暗光直视镜头的励志独白，以画面左侧留白处逐词弹出的极简白色字幕卡住语音重音，再以黑场收尾，用最低制作成本营造“深夜真心话”的亲密感与感染力。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 用户有一段短观点/励志/情感文案，想做成高完播的竖版口播
- 用户想复刻暗调、直视镜头、简约字幕的“真心话”风格
- 用户已有横版口播素材，想快速包装成竖版爆款格式
- 需要低成本、单机位即可完成的情绪型内容

## Inputs

- 独白文案（10–20秒，3–5句）或现成口播素材
- 说话人：真人拍摄素材，或用于AI生成的人物外观描述（非真实名人）
- 语言与字幕语言
- 可选：背景音乐偏好、强调词列表

## Workflow

1. 精简文案至3–5句，首句以一个高概念关键词开头作为钩子，标注每句的重音词与强调词（全大写）。
2. 设计画面：暗室、单一正面柔光、人物偏右，左侧留暗部字幕区，固定平视机位。
3. 若需AI生成：先出关键帧，再用口型驱动或图生视频生成口播镜头；若为真人：给出布光与拍摄指导。
4. 横版画面放入9:16画布，上下黑边，降饱和压暗。
5. 将字幕切成1–3词一组，放在负空间，按重音帧弹出；强调词全大写；收尾句使用逐字高亮。
6. 加低音量钢琴/氛围垫乐，人声主导。
7. 最后一句后0.5秒淡出黑场，检查循环衔接，导出。

## Techniques

- **重音同步关键词字幕**：1）将口播转写为文本并标出重音词；2）每次只显示1–3个词，在说出该词的那一帧弹出（轻微淡入或缩放）；3）关键情绪词改全大写或加粗换行；4）字幕放在人物身旁的负空间而不是底部，与脸部处于同一视线高度。（见镜头 1）
- **暗调直视的私密口播**：关掉房间主灯，只用屏幕或一盏小灯做正面柔光，背景压暗；镜头放在眼平稍下，人物直视镜头，用手势标记句子重点。调色时降饱和、压黑位。（见镜头 1）
- **横版素材竖版黑边包装**：将横版画面居中放入9:16画布，上下保留黑边，制造电影感并让观众注意力集中在中部；黑边区域也方便与结尾黑场无缝衔接。（见镜头 1）
- **偏位构图预留字幕区**：拍摄时让人物偏右（或偏左）占画面三分之二，另一侧留出干净暗部作为字幕舞台，避免文字压在脸上。（见镜头 1）
- **淡出黑场收尾**：最后一句话说完后约0.5秒将画面淡出到全黑，制造停顿余韵，同时让视频循环播放时首尾衔接自然。（见镜头 1）

## Structure of the reference

- Format: 9:16（实际画面为横向16:9左右素材，上下加黑边居中放置）, 13.9 s, 1 shots — 全程一镜到底，0 次剪切/分钟；节奏完全由口播语速和字幕逐词弹出（约每0.5–1秒换一组词）驱动，结尾约0.5秒淡出至黑场。
- Hook: 0–1秒：昏暗房间里人物直视镜头、双手指尖相抵做出“要讲重点”的姿态，左侧留白处同时弹出单个关键词“Winners”——强概念词+直视+暗调，让观众立刻进入“有人要对我说真心话”的情境。
- Beats: 钩子（0–1s）：直视镜头 + 单个高概念词字幕（如“Winners”）抛出主题 → 铺垫（1–7.7s）：口播展开观点，字幕逐词/逐短语跟随重音出现，手势配合强调 → 转折强调（约7s）：关键句中强调词全大写放大（如“Take the BIGGEST”），配竖指手势 → 收尾（8–13.5s）：语气放慢、对话式倾诉，逐字高亮字幕强化情绪落点 → 黑场（约13.5–14.2s）：画面淡出到全黑，留出余韵并便于循环播放

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–14.2 | MCU（胸部以上中近景），人物偏右构图，左侧留出约三分之一负空间放字幕 | 固定机位（可能是手机自拍），无运动；结尾淡出至黑 | open | 用一个连续镜头承载全部情绪：暗调营造私密感，直视制造对话感，字幕把口播的重音可视化，黑场作为句号与循环点。 |

## Prompt templates

### 暗光口播关键帧

```text
Vertical 9:16 frame with black bars top and bottom; inside, a horizontal dim-lit medium close-up of {subject_description} wearing {plain_dark_clothing}, sitting in front of {dark_background} in a nearly unlit room, positioned right of center, looking straight into the camera, {hand_gesture}, soft single frontal light from a screen, deep shadows, muted desaturated cool tones, subtle phone-camera grain, empty dark space on the left for text.
```

### 口播视频生成

```text
Static locked-off camera, {subject_description} speaks earnestly and directly to the camera in a dark room, calm intimate tone, natural small head movements, gestures: {gesture_sequence}, lip movement matching the line "{line_text}", single soft frontal light, low saturation, no camera movement, ends with a slow fade to black.
```

### 字幕节奏表

```text
台词：{line_text}｜分组：{word_group_1} / {word_group_2} / {word_group_3}｜强调词（全大写）：{emphasis_word}｜位置：画面{left_or_right}侧负空间，与眼睛同高｜样式：白色细体无衬线，{pop_or_fade}出现，收尾句逐字高亮
```

## QA checklist

- 前1秒是否同时出现直视镜头和一个高概念关键词字幕？
- 画面是否足够暗、背景沉入暗部、只有人脸被柔光照亮？
- 人物是否偏一侧并为字幕留出干净负空间，字幕未遮挡脸部？
- 每次是否只显示1–3个词，且出现时机与语音重音对齐（误差≤3帧）？
- 是否至少有一个全大写强调词配合手势出现？
- 竖版画布是否上下加黑边且画面居中？
- 结尾是否淡出至全黑并能自然循环？
- 人声是否清晰盖过背景音乐？

## Pitfalls

- 把字幕放在底部整句显示，会失去“重音可视化”的节奏感。
- 灯光过亮或背景杂乱，会破坏深夜私密氛围。
- 字幕字体过粗、过花哨或加彩色描边，与极简暗调风格冲突。
- 文案过长（超过20秒），单镜头会显得拖沓，完播率下降。
- AI口播口型不同步或表情僵硬，直视镜头的亲密感会变成违和感。
- 强调词过多，全大写失去强调效果；每句最多一个。
- 模板中使用真实名人形象作为主体。

## Likely tools

CapCut/剪映（自动字幕+逐字高亮模板）, 可能为真人手机拍摄；若用AI复刻可用 HeyGen / Hedra 类口播数字人或 Kling / Veo 图生视频 — 推测：手机前置摄像头横拍暗光口播 → 导入剪映/CapCut，放入9:16画布加黑边 → 自动识别字幕后改为左侧短词弹出样式、强调词全大写 → 叠加励志背景乐 → 结尾淡出黑场。若用AI制作：先生成暗光人物关键帧，再用口型驱动/图生视频生成口播，最后同样在剪辑软件中加字幕。 (confidence: low)

## Open questions

- 无法听到音频：口播内容、是否有背景音乐及其类型均为推测。
- 无法确认是真人手机拍摄还是AI生成的数字人口播；画面质感更像真人自拍。
- 仅有3张关键帧，字幕的具体动画（弹出、淡入、逐字高亮）细节无法完全确认，部分依据筛选模型描述。
- 约7.7–8.0秒间的内容未覆盖在筛选片段中。
- 黑场开始的确切时间点无法精确判断（推测约13.5秒起）。
