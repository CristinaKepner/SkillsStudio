---
name: 8-bit-retro-arcade-director
description: "8-bit 复古街机 / 8-bit retro arcade（视觉风格）：先判断要做什么：单张图、角色 sprite、场景/关卡、首帧、5 秒图生视频还是 15 秒完整短片；流程按需求理解→主题定位→像素风格→角色/敌人/道具/关卡/UI 设计→资产规划→图像提示词→分镜→视频提示词→剪辑与音效建议。 当用户提到8位、8-bit、像素、像素风、复古游戏、街机、红白机、8-bit、pixel art、retro arcade、nes、chiptune时使用。"
---

# 8-bit 复古街机 · 8-bit retro arcade

维度：视觉风格 · 价值：med · 适用输入：idea、reference-image

## 风格锚点

8-bit 像素画，16 色限定色板，粗糙抖动，可见像素网格，CRT 扫描线，横版卷轴游戏机位

8-bit pixel art, limited 16-color palette, chunky dithering, visible pixel grid, CRT scanlines, side-scrolling game camera, chiptune mood

## 做法

- 先判断要做什么：单张图、角色 sprite、场景/关卡、首帧、5 秒图生视频还是 15 秒完整短片；流程按需求理解→主题定位→像素风格→角色/敌人/道具/关卡/UI 设计→资产规划→图像提示词→分镜→视频提示词→剪辑与音效建议。
- 限定色板与像素网格全片一致；镜头用游戏机位（横版卷轴、俯视、固定屏）；动作按关键帧节拍跳变，不做平滑插值。
- HP 条、分数、关卡标题等 UI 元素是画面语言的一部分；禁止写实光照和景深。

## 节点配方

```text
text(主题) → table(角色/道具/关卡) → image-generate(sprite 与场景) → camera(横版) → video-generate
```

## 触发词

8位 · 8-bit · 像素 · 像素风 · 复古游戏 · 街机 · 红白机 · 8-bit · pixel art · retro arcade · nes · chiptune

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown。由 SkillsLab 导出，规则经过整理。
