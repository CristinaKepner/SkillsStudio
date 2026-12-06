---
name: epic-symmetrical-reveal
description: "生成对称构图的宏大史诗场景，并在缓慢推进中使局部关键物品依次从前景浮现，适用于神话或奇幻题材展示。"
---

# 对称史诗构图与局部动态浮现

通过对称构图、缓慢推进运镜与局部发光元素的动态浮现，营造宏大的神话史诗感。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 展示宏大对峙场景
- 表现史诗感和神圣感
- 画面中需要戏剧性地出现新元素

## Inputs

- 中心主体
- 两侧对峙元素
- 环境与光影
- 左侧浮现物
- 右侧浮现物

## Workflow

1. 构建包含中心巨型主体和两侧对立元素的对称构图提示词，设定史诗级光影。
2. 生成静态参考图，检查构图平衡及前景空间。
3. 使用图生视频模型，设定轻微推进运镜。
4. 添加前景动态演变提示，使物品依次浮现。

## Techniques

- **对称构图与局部元素演变**：1. 提示词中强调对称构图与中心巨物。2. 设置推镜头（Push in）增强沉浸感。3. 利用视频模型的动态控制，让特定物品（如发光罐子）在前景左右依次浮现。（见镜头 1）

## Structure of the reference

- Format: 16:9, 8 s, 1 shots — 缓慢平稳，无剪辑
- Hook: 巨龟背负山峰与巨蛇的宏大对称构图瞬间抓住眼球。
- Beats: 展示宏大对峙场景 → 左侧浮现发光金罐 → 右侧浮现暗色陶罐

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 4.0–12.0 | WS | push in | open | 展现神话高潮瞬间及关键道具的诞生过程。 |

## Prompt templates

### 静态图生成

```text
Cinematic wide shot, fantasy epic. {中心主体} in the center, surrounded by {环境与光影}. On the left and right, {两侧对峙元素} are engaged in struggle. Symmetrical composition. Dramatic lighting, hyper-realistic, 8k.
```

### 视频生成

```text
Slow camera push in. {环境与光影} moving naturally. In the foreground, a {左侧浮现物} emerges from the surface on the left, followed by a {右侧浮现物} emerging on the right.
```

## QA checklist

- 构图是否严格对称
- 主体是否具史诗感
- 运镜是否平稳
- 前景物品是否成功浮现并带光效

## Pitfalls

- 画面过度拥挤失去重点
- 两侧动作幅度过大破坏对称
- 浮现物品与环境融合度差

## Likely tools

Midjourney, Seedance — 先用 Midjourney 或类似模型生成高品质对称构图静态图，再导入 Seedance 进行图生视频，并添加运镜与局部动态提示词。 (confidence: high)

## Open questions

- 不确定前景宝物是模型一次性自然生成还是后期合成的。
- 无音频，无法确认实际音效配合情况。


## 来源

逆向自一条社区 Seedance 视频（素材许可：CC BY 4.0 (YouMind-OpenLab/awesome-seedance-2-prompts)）。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
