---
name: director-skill-cinematic-director
description: "DirectorSKILL 导演方法（调度/coverage/修复梯） / DirectorSKILL cinematic director（工种方法）：顺序：拆潜台词→beat 图→选导演透镜→导演手册（不变量：身份句、光向、年代、色板）→调度→镜头表→关键帧策略→提示词→声音→剪辑→QC；最多问一个问题。 当用户提到导这场戏、调度、走位、镜头表、coverage、正反打、轴线、像幻灯片、幻灯片感、导演方法、direct this scene、blocking、coverage、shot list、slideshow、axis、director's book、beat sheet时使用。"
---

# DirectorSKILL 导演方法（调度/coverage/修复梯） · DirectorSKILL cinematic director

维度：工种方法 · 价值：high · 适用输入：idea、script、reference-image

## 做法

- 顺序：拆潜台词→beat 图→选导演透镜→导演手册（不变量：身份句、光向、年代、色板）→调度→镜头表→关键帧策略→提示词→声音→剪辑→QC；最多问一个问题。
- 先调度再取景：每场先定「谁的场」和情绪变化；coverage 至少 master + 2；守 180° 轴线、视线匹配与 30° 规则。
- 类型默认：恐怖要静止，喜剧要广角长停留，竖屏是重新调度不是裁切。
- 导演透镜优先级：导演透镜 > 类型手册 > 工程基调 > 默认；透镜含焦段套、机位、景别偏好、构图、光、色板、负向补充。
- 提示词四型：S1 只写运动、S2 完整、S3 首尾帧、S4 多镜带时间码；一个提示词请求只给一个提示词，不给一整包。
- 修复按 8 级成本梯：改词→改参数→重生成→重做关键帧→v2v→重规划→剪辑解决→删镜；关键帧上过 Gate 1 再生成视频。

## 节点配方

```text
text(导演手册不变量) → light → views → table(镜头表) → camera → image-generate(关键帧) → if(Gate 1) → video-generate
```

## 触发词

导这场戏 · 调度 · 走位 · 镜头表 · coverage · 正反打 · 轴线 · 像幻灯片 · 幻灯片感 · 导演方法 · direct this scene · blocking · coverage · shot list · slideshow · axis · director's book · beat sheet

## 来源

外部技能仓库（只借规则，不复制原文） · 许可：MIT。由 SkillsLab 导出，规则经过整理。
