---
name: story-driven-video
description: "故事驱动短片流程 / Story-driven video pipeline（流程骨架）：先定全片规格（标题、类型、画幅、时长、视觉风格、语言），再出分镜，再元素图→关键帧→镜头视频→音轨→合成；每个阶段停下让导演确认，不一口气跑完。 当用户提到故事、剧情、短片、叙事、微电影、讲一个、分镜、剧本、story、narrative、short film、plot、storyboard、screenplay、micro film时使用。"
---

# 故事驱动短片流程 · Story-driven video pipeline

维度：流程骨架 · 价值：high · 适用输入：idea、script

## 做法

- 先定全片规格（标题、类型、画幅、时长、视觉风格、语言），再出分镜，再元素图→关键帧→镜头视频→音轨→合成；每个阶段停下让导演确认，不一口气跑完。
- 关键元素先定义：主体、场景、道具各出一张元素图；角色有多种状态就分别写明；角色描述带声音特征，方便后面配音匹配。
- 优先 10–15 秒带内切的长镜头，内切按剧情节奏，用「第一段(0–4s)…切到(4–8s)…」写明；单镜不超过模型上限。
- 每镜必写三样：场景引用、确切台词或内心独白、景别+角度+运镜。
- 关键帧用 i2i 同时引用元素图和同场景上一镜的关键帧（站位、朝向、表情靠它锁）；镜头视频同时引用元素图与本镜关键帧。
- 图像提示词按「六要素」写成连贯自然语言：风格锚点用具体作者/影片、构图与景别、主光+负补光、单一主色占 90% 的克制调色、渲染质感、潜台词与微表情。
- 视频提示词写变化不写静态：主体+动作、背景+动作、镜头+动作；无台词写「no dialogue」；始终加「no music」「no subtitles」。

## 节点配方

```text
text(规格) → table(分镜) → views(角色三视图) → image-generate(元素图) → image-generate(关键帧 i2i) → camera → video-generate(i2v) ; if(一致性) → image-edit
```

## 触发词

故事 · 剧情 · 短片 · 叙事 · 微电影 · 讲一个 · 分镜 · 剧本 · story · narrative · short film · plot · storyboard · screenplay · micro film

## 来源

项目技能 · 许可：Flova 用户提供的 Markdown；保留作者与封面。由 SkillsLab 导出，规则经过整理。
