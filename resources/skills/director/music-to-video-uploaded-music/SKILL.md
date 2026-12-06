---
name: music-to-video-uploaded-music
description: "Music to video (Uploaded Music) / Music to video (Uploaded Music)（流程骨架）：Performance prompt template: Camera Movement + Speaker's Emotion + Speaking State + Specific Physical Actions + optional background events; keyframes chained across shots 当用户提到音乐转视频、上传音乐、歌词MV、MV制作、音乐可视化、唱歌、口型、音乐驱动、music to video、uploaded song、lyric video、MV、beat analysis、singing performance、lip sync、timestamps时使用。"
---

# Music to video (Uploaded Music) · Music to video (Uploaded Music)

维度：流程骨架 · 价值：med · 适用输入：audio

## 做法

- Performance prompt template: Camera Movement + Speaker's Emotion + Speaking State + Specific Physical Actions + optional background events; keyframes chained across shots
- 原流程阶段：music analysis (rhythm, timestamps, lyrics) → spec → storyboard → bind audio layer → elements → keyframe per shot → shot video → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：MV from uploaded track；时长参考 track length；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、ip-likeness-avoidance、lip-sync/dialogue-attribution、no-subtitles、video-prompt-dimensions。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

音乐转视频 · 上传音乐 · 歌词MV · MV制作 · 音乐可视化 · 唱歌 · 口型 · 音乐驱动 · music to video · uploaded song · lyric video · MV · beat analysis · singing performance · lip sync · timestamps

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
