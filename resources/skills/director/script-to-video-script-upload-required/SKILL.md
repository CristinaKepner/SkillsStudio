---
name: script-to-video-script-upload-required
description: "Script-to-Video (Script upload required) / Script-to-Video (Script upload required)（流程骨架）：Shot dialogue/narration/action/scene order must equal the script; only technical edits (split <=15s, add cinematography); shot = Scene + Story&Performance + Camera Language with timed cut markers; prompt-draft-before-ge… 当用户提到剧本转视频、上传剧本、剧本分镜、按剧本生成、提示词草稿、write_media_prompt、script to video、script upload、screenplay、prompt draft、shot list from script、faithful adaptation时使用。"
---

# Script-to-Video (Script upload required) · Script-to-Video (Script upload required)

维度：流程骨架 · 价值：med · 适用输入：script

## 做法

- Shot dialogue/narration/action/scene order must equal the script; only technical edits (split <=15s, add cinematography); shot = Scene + Story&Performance + Camera Language with timed cut markers; prompt-draft-before-ge…
- 原流程阶段：script summary → spec → storyboard consistent with script → prompt draft confirmation (write_media_prompt) → element images → shot videos → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：script-driven film；时长参考 each shot <=15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、handheld-micro-shake+film-grain、natural-language-prompt-formula、no-subtitles、timed-cut-markers。

## 节点配方

```text
text(规格) → table(分镜) → views → image-generate(元素/关键帧) → camera → video-generate ; if(一致性) → image-edit
```

## 触发词

剧本转视频 · 上传剧本 · 剧本分镜 · 按剧本生成 · 提示词草稿 · write_media_prompt · script to video · script upload · screenplay · prompt draft · shot list from script · faithful adaptation

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
