---
name: film-studio-stress-test
description: "film-studio 资产护照与压力测试 / film-studio asset passport & stress test（检查门禁）：每个角色/地点/道具一份护照：规范描述句原样使用不缩写，加一张灰底五视图（正、3/4、侧、背、细节）；每种状态变体（湿身、带血）是独立资产。 当用户提到一致性、不一致、换脸、漂移、压力测试、资产护照、锁定角色、角色在不同镜头、consistency、drift、stress test、asset passport、lock the character、identity lock时使用。"
---

# film-studio 资产护照与压力测试 · film-studio asset passport & stress test

维度：检查门禁 · 价值：high · 适用输入：any

## 做法

- 每个角色/地点/道具一份护照：规范描述句原样使用不缩写，加一张灰底五视图（正、3/4、侧、背、细节）；每种状态变体（湿身、带血）是独立资产。
- 压力测试矩阵：角度 × 景别 × 场景光 × 搭档资产，用便宜的 t2i/i2i 跑，逐项 pass/miss；角色要 10/10 才 locked，miss 不能被平均掉。
- 门禁法则：场景里每个角色、变体、地点、道具都 locked 之前，不能开始生成这场。
- 镜头提示词 15 块：精确人数、逐字描述、米制位置图、首帧站位、单一焦段（只在硬切处换）、镜头当作有质量的物体、0.3–0.8 秒动作拍、持续物理、真实光源、含眼神的表演；风格一句 + 60:30:10 色比。
- 迭代外科式：每版只改一行；10–15 次失败后结构性简化（拆镜、删动作、换角度）。

## 节点配方

```text
views(五视图) → image-generate(矩阵 t2i/i2i) → if(身份一致 ≥ 阈值) → video-generate ; loop(≤10 次修复)
```

## 触发词

一致性 · 不一致 · 换脸 · 漂移 · 压力测试 · 资产护照 · 锁定角色 · 角色在不同镜头 · consistency · drift · stress test · asset passport · lock the character · identity lock

## 来源

外部技能仓库（只借规则，不复制原文） · 许可：未核到明确许可证；只借规则。由 SkillsLab 导出，规则经过整理。
