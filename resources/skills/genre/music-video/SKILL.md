---
name: music-video
description: 生成 30 秒（或多段）的 MV / 致敬短片：人物设定图 → 场景图 → 人物入景关键帧 → 单段 30 秒多参考视频（画面与无人声配乐同时生成，镜头切点卡在节拍上，可多候选自动选优）→ 后期叠加片名。节点流程蒸馏自 LibTV Batch4 的 MV 聚类（63 个画布，赛事分位 0.66，全题材最高）。以真实人物为原型时，内置剪影 / 背影 / 手部呈现、不写真名、不出 Logo、不涉及私生活的约束。用户要做 MV、致敬片、纪念短片、品牌情绪片时使用。
---

# music-video：MV 与致敬短片

## 来源
- LibTV Batch4 中 LLM 题材标注为 MV / 音乐的画布共 63 个（赛事 12 个，赛事平均点赞分位 0.66，是所有题材里最高的）。主流做法是“图生图精修资产 → 多参考视频”（22 个画布）。题材草稿见 `../drafts/music-video/`。
- 高分作品的共同写法：
  - 提示词开头写【素材职责】，逐张说明每个参考图锁定什么；
  - 人物三视图和场景图分开做；
  - 镜头切点卡在音乐段落上；
  - 用胶片 / ARRI 质感统一画风。

## 和 travel-vlog 的区别
- **配乐连续**：Seedance 2.5 单段最长 30 秒，默认整支 MV 一段生成，配乐与画面同时出，没有拼接缝。数据和工具链里都没有可用的音乐生成模型，所以配乐来自 Seedance 自带音频，只做无人声配乐。
- **真实人物**：brief 里写 `real_person: true` 时，以下约束会进入规划和每一个生成提示词：
  - 画面只用剪影、背影、逆光轮廓或手部，不出现清晰正脸；
  - 生成提示词里不写真名，也不出现公司 Logo 和商标；
  - 只表现他做成的事和告别，不涉及私生活、丑闻、官司。
  - 人名只出现在后期叠加的片名卡里（`title_cards`，ffmpeg 叠加）。
  - 规划里关于标题、字幕的句子会被自动剔除，不进入生成提示词。
- 执行引擎（Ark 生成、多候选选优、拼接、MOSS 导出）与 travel-vlog 共用：`../travel-vlog/scripts/run.py`、`judge.py`。

## 怎么用
```bash
cd libtv_batch4_analysis/skills/music-video
python3 scripts/run.py --brief examples/brief_jensen_tribute.json --style cinematic_tribute --takes 2            # 只出计划
python3 scripts/run.py --brief examples/brief_jensen_tribute.json --style cinematic_tribute --takes 2 --execute --max-cost 100
python3 scripts/run.py --resume <run_dir> --takes 2 --execute
```
- 画风预设：`cinematic_tribute`（电影感致敬）、`neon_epic`（霓虹科技史诗）、`ink_poetic`（水墨诗意）。
- 费用：720p、30 秒一条约 ¥45；2 个候选约 ¥91，加上 11 张图约 ¥3。
- 产物写在 `skill_runs/music-video/<run>/`：`final.mp4` 是叠加片名后的成片，`media/final_clean.mp4` 是无字版。

## 节点
N0 计划 → N1 设定图 → N2 场景 ×K → N3 关键帧 ×K → N4 30s 多参考视频（N 个候选）→ N4s 选优 → N5 拼接 → N6 片名（ffmpeg drawtext）。

## 已知问题（2026-11-14 实测）
- **成长型主题**（例如“一粒沙变成芯片”）：成品设定图作为参考图 1 时会锁得过强，成品芯片会提前出现在第 2 镜。下一版应只在主体“成形”之后的镜头挂设定图，前面的镜头只用场景参考。
- **真实人物**：以剪影呈现为主，但仍可能出现暗部侧脸轮廓（致敬 MV 第 19 秒）。生成后要人工逐镜检查。
- **评审偏差**：doubao 在两两对比里对同一对候选，无论正反顺序都偏向同一个字母，对比信号会全部记成平局，选优实际只靠单条打分和切镜命中。
