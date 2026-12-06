---
name: audio-first-video-creation
description: "Audio-First Video Creation / Audio-First Video Creation（流程骨架）：Lock shot count/duration before generating audio, then generate whole audio timeline once and cut video to it 当用户提到音频优先、先配音再出画、声音驱动、对白驱动、旁白视频、先做音频、音频生成视频、audio first、voice-driven video、dialogue-led、audio timeline、narration video、lip-sync from audio、Seed Audio时使用。"
---

# Audio-First Video Creation · Audio-First Video Creation

维度：流程骨架 · 价值：med · 适用输入：audio

## 做法

- Lock shot count/duration before generating audio, then generate whole audio timeline once and cut video to it
- 原流程阶段：spec → initial storyboard for audio arrangement → generate full audio timeline (MultimodalToAudio) → element images → shot videos from audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：audio-led narrative <=120s；时长参考 <=120s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

音频优先 · 先配音再出画 · 声音驱动 · 对白驱动 · 旁白视频 · 先做音频 · 音频生成视频 · audio first · voice-driven video · dialogue-led · audio timeline · narration video · lip-sync from audio · Seed Audio

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
