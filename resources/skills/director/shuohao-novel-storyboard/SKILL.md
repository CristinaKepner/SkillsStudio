---
name: shuohao-novel-storyboard
description: "shuohao 小说改编分镜（18 道检查） / shuohao novel storyboard（流程骨架）：接力：大纲→角色→美术→剧本→调度→分镜，每步结构化 JSON；分镜不写画风，画风由渲染方附加，色与光按场景锚点。 当用户提到小说改编、小说、出分镜、切镜、首帧、拆成每段 15 秒、镜头表检查、大纲、美术设定、novel adaptation、cut list、split into cuts、first-frame keyframes、storyboard validation时使用。"
---

# shuohao 小说改编分镜（18 道检查） · shuohao novel storyboard

维度：流程骨架 · 价值：high · 适用输入：script

## 做法

- 接力：大纲→角色→美术→剧本→调度→分镜，每步结构化 JSON；分镜不写画风，画风由渲染方附加，色与光按场景锚点。
- 镜头是生成出来的，多切一刀几乎不花钱：段 ≤15 秒，段内每切 2–5 秒；对白用正反打，插入特写，入场三连，每切一个主运镜。
- 同场景同光的镜头成批共享一张环境参考；调度字段写清谁在左谁在右、距离几步。
- 18 道门禁可直接做条件判断：每个 beat 恰好被覆盖一次且有序、段 ≤15s、切 2–5s、对白秒数不超过镜头秒数、集时长在目标 ±15%、单帧 ≤3 人、对白逐字、视频提示词里不出现角色名、构图数值字段齐全。
- 首帧提示词点名角色并用设定图；视频提示词用泛化身份不写名字 —— 图像节点和视频节点是两种方言。

## 节点配方

```text
text(剧本) → table(角色/美术) → table(beats) → image-generate(首帧 i2i) → video-generate(段) ; if(18 道结构检查)
```

## 触发词

小说改编 · 小说 · 出分镜 · 切镜 · 首帧 · 拆成每段 15 秒 · 镜头表检查 · 大纲 · 美术设定 · novel adaptation · cut list · split into cuts · first-frame keyframes · storyboard validation

## 来源

外部技能仓库（只借规则，不复制原文） · 许可：Apache-2.0。由 SkillsLab 导出，规则经过整理。
