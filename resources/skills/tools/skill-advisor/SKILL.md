---
name: skill-advisor
description: 规划 AI 视频（短片、广告、MV、vlog、分镜、画布建图）时，先查有没有该装的创作技能。根据 brief 或规划识别构图、镜头、光照、材质、运动、时序编排、转场和题材，从技能目录推荐技能、给出理由、适用的任务卡和安装命令；只在用户同意后安装，并记录用户的选择。
---

# skill-advisor：规划时推荐并安装技能

## 什么时候用
每次开始规划一个视频（新建、改一段、加镜头）时，在动手建图之前跑一次。一轮里最多推荐一次，不要反复打扰。

## 怎么做
1. 把用户的请求（和已有的分镜、规划文本）交给推荐脚本：
   ```bash
   python3 scripts/suggest.py "<用户请求原文>"            # 人读
   python3 scripts/suggest.py --json "<用户请求原文>"     # 程序读；含 brief_sha
   ```
2. 对已安装的技能：直接按它的 SKILL.md 规划（任务卡、画布配方、提示词模板）。
3. 对未安装、匹配分高的技能：
   - **有人在交互**（终端里的 Claude Code）：用一句话说明推荐理由（命中的词、它能解决什么、是否花钱），问用户要不要装。
     同意后执行 `python3 scripts/install.py install <id> --brief-sha <sha>`；拒绝时执行 `python3 scripts/install.py decide <id> --decision declined --brief-sha <sha>`。
   - **无人值守**（DirectorX 的 Director 回合）：不要安装，也不要停下来等待。按现有能力完成这一轮，在 `write_summary` 末尾加一句
     “可安装技能 <id>：<一句理由>”，安装命令写在回合的文字说明里。
4. 新装的技能下一个会话才会加载；当前回合按 SKILL.md 文本照做即可（可以直接读源目录里的 SKILL.md）。

## 规则
- 不安装草稿（status=draft）技能，只引用它的范例。
- 不替用户决定花钱：技能里的执行脚本只在用户批准后运行；DirectorX 中生成一律走画布由用户批准。
- 不覆盖不是本工具安装的同名目录。
- 推荐、安装、拒绝都会写入 `<目标目录>/.craft-skills/events.jsonl`。这是数据飞轮的反馈数据（哪些推荐被接受、接受后成片是否更好），不要删。

## 目录
`catalog.json`：所有技能，含 7 个工艺技能（附任务卡和实测结论）、引擎 craft-kit、2 个可执行题材技能、11 份题材草稿，以及外部镜头库（打包在 craft-camera 里）。
重建：`python3 scripts/build_catalog.py`。
