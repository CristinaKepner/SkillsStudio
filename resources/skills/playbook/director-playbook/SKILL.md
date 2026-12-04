---
name: director-playbook
description: "AI 视频导演手册：149 条按七个维度（流程骨架、导演方法、视觉风格、题材形式、工种方法、检查门禁、特效模板）组织的生成式影视规则。规划或审查任何 AI 视频（广告、短剧、vlog、MV、解释片）时使用：先按需求选维度，再读对应 references 文件。 A 149-rule playbook for planning and reviewing AI-generated video, organised by workflow, director method, visual style, genre, craft role, QA gate and effect template."
---

# Director playbook / 导演手册

149 条规则，来自 SkillsLab 对 19 个公开技能仓库与内部评测的整理（只借规则，不复制原文）。每个维度至多选一条主规则，叠加通用生产规则。

## 怎么用 / How to use

1. 从用户需求判断题材形式、时长、画幅。
2. 每个维度最多挑一条最贴切的规则（见下方索引），通读其 guidance。
3. 规划镜头与提示词时逐条落实；审片时把检查门禁当作清单。

## 维度索引 / Axes

- **检查门禁 / QA gate** (4) — 一致性压力测试、审片清单；映射到 Semantic If / Loop → `references/qa.md`
- **流程骨架 / Workflow** (15) — 阶段顺序、确认点、一致性锁；决定节点图的形状 → `references/workflow.md`
- **题材形式 / Genre / format** (57) — 广告、短剧、vlog、解释片、代码渲染…；决定时长、画幅、结构 → `references/genre.md`
- **导演方法 / Director method** (34) — 名导方法、调度、coverage、节奏；决定镜头怎么拍 → `references/director.md`
- **视觉风格 / Visual style** (20) — 色盘、光、镜头、材质；决定 project.style 与节点 prompt 里的风格锚点 → `references/visual.md`
- **工种方法 / Craft role** (8) — 摄影、提示词写法、声音等单一工种的操作规则 → `references/role.md`
- **特效模板 / Effect template** (11) — 固定 1–2 镜的爆款效果配方（破屏、变身、直播机位）；决定一个镜头怎么拍，不决定全片 → `references/effect.md`
