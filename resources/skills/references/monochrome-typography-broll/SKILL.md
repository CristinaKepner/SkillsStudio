---
name: monochrome-typography-broll
description: "通过黑白B-Roll、高饱和章节卡与居中单词排版，制作高对比度、快节奏的转场混剪，适合口播包装。"
---

# 黑白B-Roll动态排版混剪

结合纯色章节卡、极简黑白B-Roll与居中单字排版，打造高对比度且快节奏的视觉冲击。

> Draft reverse-engineered by SkillsLab Studio from a reference video. Review before use. The source video is not included.

## When to use

- 需要为静态口播添加动态视觉转场时
- 拆解工作流或操作步骤时
- 强调核心关键词时

## Inputs

- B-Roll素材或生成提示词
- 对应的单字/短语文本列表
- 品牌/主题高饱和颜色

## Workflow

1. 生成纯色背景加文本的章节提示卡。
2. 处理B-Roll素材，将其去色并提升对比度转化为黑白风格。
3. 按0.8至1.2秒的短促节奏剪辑B-Roll序列。
4. 在每个B-Roll片段正中心叠加对应的白色单字文本。
5. 将章节卡与B-Roll序列组合拼接。

## Techniques

- **黑白去色与文字高亮**：将B-Roll素材完全去色，降低背景干扰，在画面正中心叠加白色的单字文本，使文字在低饱和背景中脱颖而出。（见镜头 2, 3, 4, 5, 6, 7, 8）
- **极简纯色章节卡**：使用高饱和度纯色作为背景，配以大字号数字或标题，持续约0.8秒，用强烈的色彩反差打断视觉惯性并引入新主题。（见镜头 1）

## Structure of the reference

- Format: 9:16, 7.32 s, 8 shots — 极快节奏，卡点剪辑（65 cuts/min）
- Hook: 鲜艳的纯蓝背景搭配优雅的衬线体数字，瞬间重置视觉并提示新章节。
- Beats: 章节卡提示 → 工作流B-Roll快剪 → 结果展示与互动

| # | Time (s) | Size | Camera | In | Purpose |
|---|---|---|---|---|---|
| 1 | 24.4–25.2 | ECU | static | open | 视觉重置与章节分割 |
| 2 | 25.2–26.4 | CU | static | cut | 引入素材与上下文 |
| 3 | 26.4–27.1 | MS | static | cut | 展示录制动作的起始 |
| 4 | 27.1–28.0 | CU | static | cut | 提供录制的元视角 |
| 5 | 28.0–29.0 | MS | static | cut | 展示后期制作过程 |
| 6 | 29.0–29.7 | CU | static | cut | 聚焦工作内容细节 |
| 7 | 29.7–30.4 | MS | static | cut | 展示完整工作空间 |
| 8 | 30.4–31.6 | CU | static | cut | 打破第四面墙，建立观众连接 |

## Prompt templates

### b-roll-prompt

```text
黑白摄影，高对比度暗调，{subject}在{environment}中进行{action}，电影感质感，极简构图 --ar 9:16
```

### chapter-card

```text
纯{color}色背景，正中心有白色的优雅衬线字体写着'{text}'，极简主义设计 --ar 9:16
```

## QA checklist

- B-Roll画面是否为纯黑白且具备高对比度？
- 叠加文本是否严格居中且字数极少（单词为主）？
- 镜头切换是否干净利落（硬切无特效）？

## Pitfalls

- 黑白B-Roll的中心区域过亮，导致白色文字难以辨认。
- 单个镜头时长过短或文本过长，观众来不及阅读。

## Likely tools

Premiere Pro, CapCut — 实拍素材导入剪辑软件 -> B-Roll批量去色并加对比度 -> 根据旁白音频波形切片 -> 添加颜色卡与居中文本层。 (confidence: high)

## Open questions

- 具体的音频节奏点细节
- 使用的个别素材是实拍还是图库内容


## 来源

逆向自一条爆款短视频。只保留我们自己的拉片分析与可迁移做法，不含原视频、原提示词与作者信息。
