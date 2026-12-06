---
name: awesome-opus5-5-videos
description: "代码渲染动效（Opus 5.5 视频索引） / Code-rendered motion (awesome-opus5-5-videos)（题材形式）：一镜一个想法；先分析音乐（tempo、节拍网格、drop），每个切点落在重拍上。 当用户提到代码视频、动效、动态图形、信息图、数据可视化、爆款动画、html 动画、片头动画、motion graphics、kinetic typography、code-rendered、html animation、data visualization、explainer animation、flythrough时使用。"
---

# 代码渲染动效（Opus 5.5 视频索引） · Code-rendered motion (awesome-opus5-5-videos)

维度：题材形式 · 价值：med · 适用输入：idea、audio

## 做法

- 一镜一个想法；先分析音乐（tempo、节拍网格、drop），每个切点落在重拍上。
- 画面状态是时间的纯函数 seek(t)：禁 CSS 动画和定时器，逐帧录制才确定；亚帧混合做运动模糊。
- 克制清单：禁冲击波环、粒子爆发、RGB 分离、镜头光晕、网格地面、弹性缓动。
- 渲染前抽 20 帧以上检查杂乱与重叠；产品类必须用真实截图，不用占位卡。
- 在画布里用 HTML 节点承载画面，window.film.frame(t) 驱动时间；用索引脚本按关键词/类别找参考并注明出处。

## 节点配方

```text
text(brief) → html(画面) → video(录制产物)
```

## 触发词

代码视频 · 动效 · 动态图形 · 信息图 · 数据可视化 · 爆款动画 · html 动画 · 片头动画 · motion graphics · kinetic typography · code-rendered · html animation · data visualization · explainer animation · flythrough

## 来源

项目技能 · 许可：MIT（yihui-dev/awesome-opus5-5-videos 索引）；提示词归各创作者。由 SkillsLab 导出，规则经过整理。
