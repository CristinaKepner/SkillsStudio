---
name: romantic-temporal-montage
description: "生成一段跨越时空的浪漫蒙太奇视频，通过角色眼神交汇、特写动作（如拾物）和服装场景的对比转换，营造前世今生或岁月流转的情感深度。"
---

# AI国风微电影前世今生转场与借物传情

通过跨时空的角色变装剪辑与特写镜头的细腻动作，营造东方古典浪漫的情感拉扯与宿命感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 想做一个具有前世今生宿命感的视频
- 需要制作婚礼预告或概念片
- 希望展现人物不同人生阶段的情感连接

## Inputs

- 人物外貌描述
- 场景A（如：初遇的庭院）及服装
- 场景B（如：盛大的婚礼）及服装
- 核心意象物品（如：落花、信物）

## Workflow

1. 根据人物描述，生成在场景A和场景B下的角色基础图像，确保面部特征一致。
2. 针对场景A，生成两人同框的全景、单人看向对方的特写、以及与{核心意象物品}互动的特写（如花落、捡起）。
3. 针对场景B，生成角色进行仪式性准备动作的特写（如穿戴华服、整理妆容）。
4. 使用图生视频模型将图像转为微动视频，控制动作幅度以求细腻。
5. 将视频片段按“场景A相遇 -> 场景B仪式特写 -> 场景A物品互动与凝视”的逻辑进行剪辑，配合抒情文案。

## Techniques

- **跨时空情感蒙太奇**：将角色在不同人生阶段（如初遇的素衣与成婚的华服）的画面直接剪辑在一起。利用相似的景别（如两人都是特写）或连贯的情感流露（凝视 -> 咬唇纸），在保持情感线条不断的情况下实现时空的跳跃。（见镜头 2, 3, 4）
- **落花特写与动作顺剪**：在常规的中全景走动镜头中，突然切入一个微小物品（如落花）掉落的特写镜头。随后通过角色的手入画捡起该物品，再接回角色看着物品的特写反应镜头。以此来拉长叙事时间，制造情绪顿点。（见镜头 5, 6, 7）

## Structure of the reference

- Format: 16:9, 15.73 s, 8 shots — 舒缓浪漫，约30剪切/分钟
- Hook: 男女主角在古风庭院中唯美对视，瞬间确立国风唯美的基调。
- Beats: 日常情境铺垫 → 跨时空婚礼蒙太奇 → 回归日常与动作细节 → 借物抒情与留白余韵

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 3.3–4.8 | WS | static | open | 建立初遇的场景与人物关系。 |
| 2 | 4.8–6.2 | CU | static | cut | 将视觉焦点集中在女子的情感表达上。 |
| 3 | 6.2–8.3 | CU | static | cut | 跨时空跳转至婚礼准备时刻，展现极致的华丽与期待。 |
| 4 | 8.3–11.7 | MS | pan | cut | 展示婚服细节并引出男主在同一时空的存在。 |
| 5 | 28.9–30.3 | WS | static | cut | 画面回到日常时空，表现两人同行的画面。 |
| 6 | 30.3–33.6 | CU | tilt | cut | 用落花的特写打断行走的节奏，赋予物品情感象征意义。 |
| 7 | 33.6–35.0 | CU | static | cut | 展现男子对落花（及女主）的珍视与若有所思。 |
| 8 | 35.0–36.2 | MS | static | cut | 营造离别与不舍的余韵，强化宿命感。 |

## Prompt templates

### scene-a-look

```text
Close up, a {character_appearance} wearing {outfit_a} in {scene_a}, looking tenderly off-screen, soft daylight, cinematic lighting, photorealistic.
```

### scene-b-ritual

```text
Close up, a {character_appearance} wearing grand {outfit_b} in {scene_b}, performing a delicate preparation action, warm rich lighting, highly detailed, cinematic.
```

### object-interaction

```text
Close up, a hand wearing {outfit_a} gently picking up a {symbolic_object} from the ground in {scene_a}, shallow depth of field, delicate movement.
```

## QA checklist

- 两个场景的人物面部特征是否保持一致？
- 时空转换的剪辑点是否有眼神或情绪的连贯性？
- 是否包含了至少一个物品特写镜头来调节节奏？

## Pitfalls

- AI生成不同服装时人物长相偏移过大，失去同一角色的连贯感。
- 视频生成时动作幅度过大导致画面崩坏（如手部结构变形）。
- 缺乏环境光影对比，导致两个时空视觉差异不明显。

## Likely tools

LibTV, Midjourney, CapCut — 极大概率是先用 Midjourney 生成具备面部一致性的角色和不同服饰场景的静帧，然后导入 LibTV（或类似图生视频大模型）通过提示词控制细微动作（如抿唇纸、捡花），最后在 CapCut 中进行剪辑并添加字幕与配音。 (confidence: high)

## Open questions

- 镜头4中从新娘变为新郎的转换，无法确切判断是AI生成时发生的形变（morph）特效，还是两个独立镜头的快速硬切或遮罩转场未被系统识别拆分。
- 具体的音频内容（对白和背景音乐的具体旋律）只能根据字幕和画面氛围推测。


## 来源

逆向自一条赛事作品。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
