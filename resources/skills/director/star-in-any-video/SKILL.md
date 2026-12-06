---
name: star-in-any-video
description: "Star in Any Video / Star in Any Video（特效模板）：Camera movement inheritance is highest priority (frame-aligned to original); dynamic color matching of replaced region to original tonality 当用户提到换脸、换人、替换角色、视频换主角、换背景、主角替换、二创、人物替换、face swap、character replacement、star in video、background swap、subject replace、video editing replace、camera movement inheritance时使用。"
---

# Star in Any Video · Star in Any Video

维度：特效模板 · 价值：med · 适用输入：reference-video

## 做法

- Camera movement inheritance is highest priority (frame-aligned to original); dynamic color matching of replaced region to original tonality
- 原流程阶段：mode confirmation → shot list analysis table of source video → parameters → storyboard per source segment → generation → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：replacement of subject in uploaded video；时长参考 source length；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：lip-sync/dialogue-attribution、no-subtitles、shot-continuity。

## 节点配方

```text
image(参照) → camera → video-generate(i2v)
```

## 触发词

换脸 · 换人 · 替换角色 · 视频换主角 · 换背景 · 主角替换 · 二创 · 人物替换 · face swap · character replacement · star in video · background swap · subject replace · video editing replace · camera movement inheritance

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
