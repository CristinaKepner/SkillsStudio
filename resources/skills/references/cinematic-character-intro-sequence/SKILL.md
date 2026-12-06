---
name: cinematic-character-intro-sequence
description: "当用户需要创作多角色群像对峙或引入重要新角色的视频时触发此技能。该技能通过喧闹与静默的交叉剪辑、标志物件特写预警以及逆光花字定格，生成一套极具影视张力和压迫感的角色登场分镜与提示词序列。"
---

# 群像对峙与角色张力登场

通过喧闹配角与静默主角的动静反差，结合武器特写与逆光定格花字，完成极具压迫感的新角色亮相。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 用户需要在一个场景中引出重量级新角色时
- 希望营造剑拔弩张、一触即发的对峙氛围时
- 制作同人、武侠、黑帮或科幻题材的群像高潮段落时

## Inputs

- 场景设定 (如：赛博朋克酒吧，古代客栈)
- 喧闹配角描述 (外貌与外放动作)
- 冷静主角描述 (外貌与内敛动作)
- 新登场角色描述 (外貌与出场姿态)
- 新角色的标志性物件 (如：武器，徽章)
- 新角色的称号文字

## Workflow

1. 分析用户提供的场景与角色设定，确立画面的冷暖色调或明暗对比策略。
2. 生成第一组分镜：喧闹配角的中景动态（动作幅度大，破坏环境，如拍桌、砸杯子）。
3. 生成第二组分镜：冷静主角的特写（动作幅度极小，如静坐、微小的面部动作），与第一组形成强烈对比。
4. 生成第三组分镜：新角色标志性物件的极近特写（带有镜头光晕或特殊材质反光），作为视觉预警。
5. 生成第四组分镜：新角色的全景/中景逆光登场，指定光影方向，并规划画面留白以放置称号文字。
6. 输出完整的图生视频提示词及剪辑节奏建议，提示用户在登场镜头添加花字字幕。

## Techniques

- **动静反差剪辑法**：在群像戏中，将一个动作幅度大、情绪外放的角色（如拍桌子、站起）与一个动作极小、情绪内敛的角色（如静坐、微表情）进行交叉剪辑。通过视觉动势的落差，凸显安静角色的深不可测。（见镜头 1, 2, 3, 4）
- **物件前置的悬念登场**：在重要角色露脸之前，先给其标志性的随身物品（如发光的武器、独特的配饰）一个极近的特写镜头，配合光晕或特殊音效，拉高观众期待，随后再切入角色的全貌。（见镜头 6, 7）
- **逆光定格花字亮相**：安排角色在门口或光源前登场，利用强烈的逆光使其形成半剪影效果。在角色摆出最具张力的姿态时，画面左侧或右侧的留白处打出风格化的巨大字体（如书法字）作为角色名牌。（见镜头 7）

## Structure of the reference

- Format: 16:9, 20.23 s, 7 shots — 张弛有度，通过动静画面的交替切换积攒情绪，约22剪/分钟。
- Hook: 壮汉拍桌咆哮，酒水四溅的物理动态瞬间拉满江湖剑拔弩张的氛围。
- Beats: 喧闹配角挑衅 → 冷静主角静观 → 配角动作升级 → 主角微表情回应 → 武器特写预警 → 新角色高光登场

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 22.6–26.7 | MS | static | open | 建立冲突场景，利用配角的张狂动作定下紧张的基调，为后续的对比做铺垫。 |
| 2 | 26.7–29.2 | CU | static | cut | 与前一个镜头的喧闹形成强烈的“动静对比”，展现主角深藏不露的高手气质。 |
| 3 | 29.2–33.1 | MS | static | cut | 推动冲突升级，视觉上配角占据画面更多空间，增加压迫感。 |
| 4 | 35.1–38.2 | ECU | static | cut | 将焦点极度收缩，用极其微小的动作暗示主角内心的从容以及对新变故的察觉。 |
| 5 | 38.2–39.5 | ECU | static | cut | 作为承上启下的桥梁，用主角的台词引出真正重量级的新角色。 |
| 6 | 39.5–41.5 | CU | static | cut | 视觉预警，用标志性物件先声夺人，制造悬念和期待感。 |
| 7 | 41.5–44.9 | MS | push in | cut | 高潮释放，完成新角色的华丽登场，并迅速将其融入当前的酒桌场景中。 |

## Prompt templates

### loud_antagonist_shot

```text
Medium shot, a {antagonist_desc} in a {scene_setting}, behaving aggressively. They perform a large action: {aggressive_action}, causing physical interaction with the environment. Cinematic lighting, highly detailed.
```

### calm_protagonist_shot

```text
Close-up, side profile of a {protagonist_desc} calmly present in the {scene_setting}. They are extremely still, only performing a micro-action: {subtle_action}. Out of focus background, shallow depth of field, soft rim light.
```

### warning_object_macro

```text
Extreme close-up macro shot of {signature_object}, resting or being held. Epic cinematic lens flare hitting the surface, rich textures, hinting at immense power, dramatic lighting.
```

### epic_character_reveal

```text
Medium shot, low angle. A {new_character_desc} stands at the entrance of the {scene_setting}. Strong backlight creating a silhouette effect, dust motes in the air. Epic cinematic entrance, leaving negative space on one side for typography.
```

## QA checklist

- 动静对比是否强烈（喧闹角色动作大，冷静角色动作微小）？
- 是否有专门的物件特写镜头作为新角色登场的缓冲与预警？
- 新角色的登场镜头是否包含强烈的逆光/轮廓光设置？
- 登场镜头是否为后期添加花字留出了足够的构图空间？

## Pitfalls

- AI视频生成时物理交互（如拍桌子溅水）容易变形，建议通过图生视频工具结合运动笔刷反复抽卡，或采用局部特写规避全身穿模。
- 群像角色的面部特征容易在不同镜头中发生变化，需依赖Midjourney的角色一致性功能（--cref）保持稳定。
- 避免全篇都是中景，必须有极端的特写（ECU）来控制节奏。

## Likely tools

Midjourney (角色与场景资产生成), Kling / Runway Gen-2 (图生视频，控制物理动态), CapCut / Premiere Pro (剪辑与花字) — 首先使用 Midjourney 垫图生成具有高度一致性的《王者荣耀》风格角色和客栈场景图。然后将图片导入 Kling 或 Runway，通过局部笔刷或提示词控制特定动作（如拍桌子水花四溅、嘴唇微动、角色走动入座）。最后在剪辑软件中进行交叉剪辑，添加书法花字、光晕特效及音效。 (confidence: medium)

## Open questions

- 原视频生成具体使用了哪款图生视频模型（Kling、Runway还是其他，动作连贯性极高，特别是倒水和坐下动作）。
- 是否使用了特殊的面部重绘（ControlNet/Roop）来维持《王者荣耀》IP角色的极高还原度。
- 具体的音频素材来源，是现成的影视音效库还是专门制作的Foley。


## 来源

逆向自一条赛事作品。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
