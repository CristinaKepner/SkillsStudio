---
name: s1dashu-director-cinematic-drama
description: "s1dashu/director 剧情片提示词配方 / s1dashu cinematic drama recipe（工种方法）：每段 ≤15 秒，常规起手 5 个镜头；长对白或复杂动作用 4 或 3 个；每个镜头必须新增动作、信息、反应或后果之一；默认硬切。 当用户提到AI 电影、微电影、漫剧、把我的经历做成动画、统一音色、写 Seedance 提示词、每段 15 秒、ai micro film、seedance prompt、animated first-person、voice consistent时使用。"
---

# s1dashu/director 剧情片提示词配方 · s1dashu cinematic drama recipe

维度：工种方法 · 价值：high · 适用输入：script、idea、reference-image

## 做法

- 每段 ≤15 秒，常规起手 5 个镜头；长对白或复杂动作用 4 或 3 个；每个镜头必须新增动作、信息、反应或后果之一；默认硬切。
- 参考角色前言：「图 1 是 X 的多视角角色卡，只参考脸/发/体型/服装，不要把四视图生成四个人；音频 1 只参考音色」；参考顺序必须等于实际接线顺序。
- 一段里主要角色 ≤4–5 人；对白每 15 秒约 50–55 个汉字上限，超了拆段。
- 风格锁成纯文字规则，不用一张抽象的「统一风格参考图」替代；候选风格在导演批准样片前标为未验证。
- 先只生成第 1 段锁定音色锚点，再并行其余段；缺角色参考、槽位编号不对、音色未锁定时禁止批量生成。
- 写常规可观察的细节，不写花哨微特效；提示词像给摄影组的机位说明文件。

## 节点配方

```text
views(角色卡) → audio(音色参考) → table(分段) → video-generate(第 1 段) → if(音色/身份锁定) → video-generate(其余段)
```

## 触发词

AI 电影 · 微电影 · 漫剧 · 把我的经历做成动画 · 统一音色 · 写 Seedance 提示词 · 每段 15 秒 · ai micro film · seedance prompt · animated first-person · voice consistent

## 来源

外部技能仓库（只借规则，不复制原文） · 许可：原创内容 MIT；第三方内容另计。由 SkillsLab 导出，规则经过整理。
