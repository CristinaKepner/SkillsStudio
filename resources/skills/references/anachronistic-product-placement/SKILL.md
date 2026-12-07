---
name: anachronistic-product-placement
description: "将历史或神话等严肃题材人物与现代快消品结合，利用古今元素的视觉冲撞与人物的一本正经制造幽默反差，适用于跨界营销与趣味短片。"
---

# 神仙反差萌产品植入

将古典神话人物与现代快消品结合，利用庄重神态与现代物品的视觉冲突制造幽默感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 制作跨界联名广告
- 需要为产品注入趣味与病毒传播属性
- 设计脑洞大开的反差视觉

## Inputs

- character (古典或严肃人物)
- product (现代物品)
- setting (环境场景)

## Workflow

1. 提取角色核心视觉特征。
2. 构建结合角色的反差提示词。
3. 生成静态图像并筛选握持动作。
4. 转化为动态视频，控制微小幅度。
5. 组装片段，可添加幽默音效强化反差。

## Techniques

- **古今反差视觉绑定**：在AI生图阶段，强制将具有高度特征的古典人物与现代快消品写在同一Prompt中，要求人物保持原本的严肃或神圣姿态，仅通过物品产生违和感。（见镜头 1, 2）
- **平滑幻觉转场**：利用AI视频生成模型在较长生成时间下易发生的形态渐变（Morph）特性，或在剪辑中使用强叠化，将一个神仙的镜头无缝过渡到另一个。（见镜头 2）

## Structure of the reference

- Format: 16:9, 8.73 s, 2 shots — 平缓流畅
- Hook: 月老一脸慈祥地端起一杯现代珍珠奶茶，瞬间打破神话的严肃感。
- Beats: 神仙特写 → 展示专属现代饮品 → 多角色场景过渡

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 15.3–17.1 | MCU | static | open | 建立人物与产品的反差视觉基调。 |
| 2 | 17.1–24.0 | MCU | static | morph | 连续展示不同神仙与对应饮品的组合。 |

## Prompt templates

### character_product_shot

```text
A cinematic medium close-up of {character} wearing traditional intricate clothing, sitting solemnly in {setting}, holding a modern {product}, highly detailed, ethereal soft lighting, photorealistic, 8k.
```

## QA checklist

- 人物的服饰与神态是否符合传统设定？
- 现代产品是否清晰且具有现代工业材质感？
- 握持物品的手部是否自然无畸形？

## Pitfalls

- AI生成手部与复杂物品交互易出现畸形，需多次重绘手部。
- 人物表情若过于现代或夸张，会削弱反差带来的幽默感。

## Likely tools

Midjourney v6, Runway Gen-2, Kling — Midjourney生成包含人物与产品的静态图 -> 导入图生视频模型添加云雾与微表情 -> 剪辑软件拼接转场 (confidence: high)

## Open questions

- 镜头2中杯子和人物的无缝渐变是模型自然生成的幻觉（Hallucination）还是后期使用了高级Morph特效。
- 原始音频是否包含特定的配音台词以强化KPI压力的叙事。


## 来源

逆向自一条赛事作品。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
