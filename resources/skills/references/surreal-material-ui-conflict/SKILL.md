---
name: surreal-material-ui-conflict
description: "生成一个由奇特材质构成的主体，经历爆发后被系统UI报错限制并困住的视觉隐喻短片。适用于表达打破常规、遭遇系统限制、技术故障等主题。"
---

# 超现实材质隐喻与UI报错特效融合

通过照片拼贴材质的巨鲸意象与报错系统UI的强烈对抗，将AI生成限制转化为极具视觉冲击力的超现实短片。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想表达被规则束缚
- 做一个赛博朋克风的报错特效
- 将动物用奇怪的材质表现并被困住

## Inputs

- subject (主体，如老虎、飞鸟)
- material (构成材质，如发票、扑克牌)
- restriction_text (限制文字，如 ACCESS DENIED)
- container (限制容器，如全息展柜、铁笼)

## Workflow

1. 生成主体由{material}构成的爆发性动作画面（冲破障碍、材质飞舞）。
2. 生成主体被困在{container}中的低调压抑画面。
3. 在后期或通过强控制生成添加红色发光的{restriction_text}等UI报错元素。
4. 将画面按从高昂到压抑的情绪曲线剪辑，配合UI音效。

## Techniques

- **超现实材质替换与粒子化**：1. 确定主体（如鲸鱼）和替换材质（如照片）。2. 在提示词中明确描述主体由该材质构成（'made entirely of...'）。3. 结合动作生成材质剥离或喷发的粒子效果（'tornado of photos erupting'）。（见镜头 1, 2, 3）
- **系统UI报错与叙事融合**：1. 将屏幕UI元素（如红框、ERROR字样）作为3D实体或叠加层引入画面。2. 让UI元素与主体发生互动（如框住主体、在玻璃上弹出）。3. 利用UI文字直接传达核心冲突或隐喻。（见镜头 4, 6, 10）

## Structure of the reference

- Format: 16:9, 12.03 s, 10 shots — 快速剪辑，每分钟约48切
- Hook: 一只由无数拍立得照片构成的巨鲸冲破同样由照片组成的墙壁，激起巨大的水花。
- Beats: 照片巨鲸冲破束缚 (Hook) → 海面跃起与照片风暴喷发 (Escalation) → UI报错与玻璃缸囚禁 (Conflict) → 坠落深渊与全息线框化 (Payoff)

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–1.7 | MCU | tilt | open | 作为钩子吸引注意力，并确立核心的超现实照片材质设定。 |
| 2 | 1.7–4.0 | WS | static | cut | 展示全景，强化主体与环境的互动，升级视觉奇观。 |
| 3 | 4.0–5.5 | MCU | push in | cut | 将材质特效推向高潮，形成夸张的粒子喷发视觉效果。 |
| 4 | 5.5–7.1 | CU | push in | cut | 引入冲突，将系统报错UI具象化为囚禁主体的牢笼。 |
| 5 | 7.1–7.9 | CU | static | cut | 隐喻打破限制或受到重创的瞬间。 |
| 6 | 7.9–8.7 | WS | static | cut | 直观展现主体被系统完全压制与囚禁。 |
| 7 | 8.7–9.5 | WS | static | cut | 表现主体的坠落与无力感。 |
| 8 | 9.5–10.4 | WS | push in | cut | 氛围转入极度压抑，突出孤独与被陈列的状态。 |
| 9 | 10.4–11.0 | ECU | static | cut | 建立情感共鸣，展现绝望或失去活力的眼神。 |
| 10 | 11.0–12.0 | WS | static | cut | 揭示核心隐喻（AI工具的图像上传限制），完成叙事闭环。 |

## Prompt templates

### material_burst

```text
A massive {subject} made entirely of {material} bursting out of a wall, {material} flying in the air like a tornado, dynamic action, bright cinematic lighting, surreal highly detailed.
```

### trapped_with_ui

```text
A {subject} trapped inside a {container} in a dark room, glowing red neon text saying '{restriction_text}' floating around it, cyberpunk UI style, moody lighting, surreal concept art.
```

## QA checklist

- 主体是否清晰地展现出由指定材质构成？
- 是否有材质飞舞/解体的粒子感动态？
- UI报错文字是否醒目且带有警示感（如红色发光）？
- 前后场景的氛围是否有强烈的反差（自由/明亮 vs 被困/幽暗）？

## Pitfalls

- 材质纹理过于杂乱导致看不清主体轮廓。
- UI文字生成拼写错误（若用AI直接生成），建议后期合成文字。
- 前后镜头的主体一致性较差。

## Likely tools

Midjourney, Runway Gen-2 / Pika, After Effects — 先使用图像生成工具生成具有特定材质（照片）的鲸鱼关键帧，然后使用AI视频工具生成动态。UI报错文字和最后的标牌极大概率是在后期软件（如AE）中合成，以确保文字的准确性和发光特效的质感。 (confidence: medium)

## Open questions

- UI文字和红色边框是AI视频模型直接生成的，还是后期在AE/PR中合成的（考虑到文字的准确性，后期合成可能性较大）。
- 确切使用的AI视频模型（虽然视频中提到了Seedance 2.0，但这可能是meta-joke或创作者实际使用的工具）。
- 原始音频缺失，音效设计纯属推测。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
