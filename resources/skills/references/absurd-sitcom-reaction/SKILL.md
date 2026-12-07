---
name: absurd-sitcom-reaction
description: "生成一段包含‘荒诞脑洞画面’与‘现实无语反应’的喜剧对比短片，适用于吐槽或搞笑类短视频制作。"
---

# 荒诞喜剧反差剪辑

通过将严肃的黑白荒诞画面与情景喜剧式的真实困惑反应相衔接，制造强烈的喜剧冲突与笑点。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 我想做一个搞笑对比视频
- 帮我生成一个离谱画面和主角的无语反应
- 制作一段情景喜剧式的吐槽剪辑

## Inputs

- 荒诞场景的具体描述（年代、风格、离谱元素）
- 主角的外貌特征及所在日常场景

## Workflow

1. 根据输入的荒诞场景描述，生成具有特定电影风格（如黑白、科幻）的夸张起幅图像并转视频。
2. 根据主角特征，生成一张主角在舒适环境中表现出‘困惑/无语’的反应图像并转视频。
3. 生成主角与另一配角在日常环境（如厨房、客厅）中激烈争论的中景图像并转视频。
4. 生成主角情绪爆发（如绝望举手、抓狂）的特写图像并转视频。
5. 按顺序硬切拼接视频，确保节奏明快。

## Techniques

- **跨次元荒诞蒙太奇**：先生成一段风格极度严肃（如黑白老电影）但内容荒诞离谱的画面，紧接着硬切到现代日常环境中某人的困惑反应，利用风格和内容的双重反差制造笑点。（见镜头 1, 2）
- **固定机位情景剧调度**：采用固定的中景机位拍摄两人对话，画面保持稳定，将视觉重点完全让位于角色的夸张表情和肢体动作（如挥舞双手）。（见镜头 3, 4, 5）

## Structure of the reference

- Format: 16:9, 15.59 s, 5 shots — 节奏明快，切镜干脆，约19切/分钟
- Hook: 开场展示极具视觉冲击力的黑白荒诞历史画面，紧接着切入人物的真实困惑反应。
- Beats: 荒诞设定 → 现实反应 → 场景建立 → 冲突升级 → 情绪释放

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 0.0–2.2 | MS | static | open | 建立荒诞且严肃的视觉前提，吸引注意力。 |
| 2 | 2.2–4.7 | MCU | static | cut | 对前序画面的现实反应，点明喜剧基调。 |
| 3 | 4.7–8.1 | MS | static | cut | 建立双人对话场景，引入日常感。 |
| 4 | 27.0–31.9 | MS | static | cut | 通过夸张肢体语言升级对话冲突。 |
| 5 | 31.9–34.5 | MCU | static | cut | 释放情绪，完成喜剧包袱的收尾。 |

## Prompt templates

### absurd_hook

```text
{style} film still, {setting}, {absurd_element}, serious expressions, cinematic lighting
```

### reaction_shot

```text
{character_description}, sitting in a comfortable {everyday_setting}, touching forehead, looking extremely confused and amused, sitcom lighting
```

### argument_climax

```text
{character_description}, throwing both hands up in the air in total exasperation, arguing, {everyday_setting} background
```

## QA checklist

- 开场画面是否具有明显的风格化与荒诞感？
- 反应镜头的灯光与场景是否足够日常、接地气？
- 人物的肢体动作是否夸张且具有喜剧效果？

## Pitfalls

- 荒诞画面不够严肃，导致反差感不足。
- 对话镜头的运镜过于复杂，破坏了情景喜剧的固定机位质感。

## Likely tools

Midjourney, Runway Gen-2, Kling — 使用 Midjourney 生成一致性角色与场景的静态图像，通过图生视频工具生成微动效果（如说话、挥手），最后在剪辑软件中进行硬切组接。 (confidence: medium)

## Open questions

- 原视频的具体提示词和使用的确切AI视频模型，以及肢体动作是如何精准控制的（可能是通过垫视频或特定控制网）。
- 缺失的音频轨道具体包含怎样的音效和台词，这部分对喜剧效果至关重要。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
