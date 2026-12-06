---
name: drama-skills-short-drama
description: "zenstory 短剧生产（确认闸与审片） / zenstory drama-skills（检查门禁）：四步硬闸：有界任务→生成预览→导演看到预览后确认→执行只消费一次确认；任务/提示词/参数/输出任何改动都作废确认；失败重试要新确认。 当用户提到短剧生产、跑图、跑视频、批量执行、审稿、检查连续性、审片退回、run the approved batch、job preview、continuity check、review verdict时使用。"
---

# zenstory 短剧生产（确认闸与审片） · zenstory drama-skills

维度：检查门禁 · 价值：med · 适用输入：script

## 做法

- 四步硬闸：有界任务→生成预览→导演看到预览后确认→执行只消费一次确认；任务/提示词/参数/输出任何改动都作废确认；失败重试要新确认。
- 生产者不改源动作：不负责创作提示词、镜头、台词或音色，绝不替换剧本里的动作。
- 每场一句画风、一句光与色温，让整集读起来像一部片；连续性锁逐字粘贴进每条提示词。
- 审片结论分 APPROVE / APPROVE_WITH_NOTES / REVISE / PROVISIONAL，每条问题带位置、证据、影响、要求的修复、负责环节、严重度；技术成功不等于质量通过。

## 节点配方

```text
table(确认过的任务) → video-generate → if(审片) → image-edit
```

## 触发词

短剧生产 · 跑图 · 跑视频 · 批量执行 · 审稿 · 检查连续性 · 审片退回 · run the approved batch · job preview · continuity check · review verdict

## 来源

外部技能仓库（只借规则，不复制原文） · 许可：MIT。由 SkillsLab 导出，规则经过整理。
