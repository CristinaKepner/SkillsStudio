---
name: travel-vlog
description: 生成“角色去真实城市打卡”的旅行 vlog（萌宠 / IP 吉祥物 / 真人，15–60 秒），节点工作流复刻 LibTV Batch4 赛事数据里的旅行 vlog 聚类：角色设定图 → 场景图 → 角色入景关键帧 → 15 秒时间码多参考视频 → 拼接。可切换画风（写实旅拍、毛绒微缩、手绘水彩、3D 动画、复古胶片、日系动画）。用户要做旅行 / 城市漫游 / 一日游 / 探店 vlog、文旅宣传短片，或想要“像 LibTV 上那种小猫游城市”的视频时使用。
---

# travel-vlog：旅行 vlog 技能

## 这个技能从哪来
- 数据：LibTV Batch4 中 2,180 个有完整工作流的画布，先按“做法”（生成方式占比与连线模式）聚成 9 个工作流类，再用 doubao-seed 给每个画布打上题材、主角和画风标签。
- 旅行 vlog 类有 **36 个画布**，判定条件是 LLM 题材标签为旅游 vlog，或标题含旅行 / vlog / 一日游 / 探店；其中 8 个来自赛事。
- 代表作品：《喵三万旅行--天津篇》《小橘游齐齐哈尔vlog》《泡泡的成都一日vlog》《六元七首尔VLOG》《山野有信》《小企鹅的兰州牛肉面探店vlog》《雪王的旅行相册》。
- 成员名单、各工作流类的画像和数值分布在 `templates/cluster_profile.json`。
- 这些作品共同的节点流程（从画布连线和创建时间还原）：
  1. **角色资产**：用 text2image 出白底三视图 + 面部特写的设定图，配饰（背包、帽子、手机）一起锁定；有的作品会再用 image2image 改换装。
  2. **场景资产**：每个打卡点一张“不出现主角”的实景图，写清建筑、街景细节、时间和光线。
  3. **角色入景关键帧**：用 image2image，参考图 1 是角色设定图（只锁外观），参考图 2 是场景（锁空间与光线），生成站位或自拍姿态的静帧。
  4. **视频**：用 mixed2video 多参考生成（参考数中位 3，P75 为 7），按时间码分镜写景别、运镜、动作、台词、音效，并加上全局约束：“不要音乐、只要音效、不要字幕”“体型固定”“不能出现重复角色”。
  5. **后期**：超分、去字幕，再剪辑拼接。
- 叙事线：出门或交通 → 抵达地标 → 吃当地美食 → 拍照互动 → 收尾告别。第一镜要用主角特写当钩子。

## 输入（brief JSON，示例见 `examples/brief_hangzhou_cat.json`）
`protagonist{name, kind, look, voice}`、`destination`、`spots[]`、`foods[]`、`duration`（15 的倍数）、`ratio`、`resolution`、`story_hint`；可选 `n_scenes`。

## 画风预设（`templates/styles.json`）
`realistic_travel` 写实旅拍 · `plush_miniature` 毛绒微缩 · `watercolor_picturebook` 手绘水彩绘本 · `pixar_3d` 3D 动画 · `retro_film` 复古胶片 · `ghibli_anime` 日系手绘动画。
- 每个预设包含 `character_render / scene_render / image_suffix / video_global / negatives`，会注入到所有节点。
- 措辞取自数据里同风格的提示词，`evidence` 字段注明出处。
- 换风格只改预设，不改分镜：用 `--plan` 复用同一份 plan.json。

## 怎么用
```bash
cd libtv_batch4_analysis/skills/travel-vlog
python3 scripts/run.py --brief examples/brief_hangzhou_cat.json --style plush_miniature           # 只出计划和节点工作流，不花钱
python3 scripts/run.py --brief ... --style plush_miniature --execute --max-cost 30                 # 生成（约 ¥25 / 15 秒）
python3 scripts/run.py --brief ... --style watercolor_picturebook --plan <run>/plan.json --execute  # 同一分镜换画风
python3 scripts/run.py --brief ... --style plush_miniature --takes 3 --execute --max-cost 80       # 每段 3 个候选 + 自动选优（推荐）
python3 scripts/run.py --resume <run_dir> --takes 3 --execute                                      # 断点续跑 / 给已有运行追加候选（已提交的任务不会重复提交）
python3 scripts/validate.py <run_dir>                                                              # 验证（结构 / MOSS / 成片 / 视觉评审）
python3 scripts/compare_styles.py <out_dir> <run_dir> <run_dir> ...                                # 多风格盲测与对比图
```

**产物**：生成结果写在 `libtv_batch4_analysis/skill_runs/travel-vlog/<run>/`，包括：
- `plan.json`
- `workflow.json`：每个节点的 LibTV 类型/模式、MOSS 节点、提示词、输入输出、费用和耗时，可以直接当轨迹数据用；
- `moss_workflow.json`：MOSS r55 的 skillslab.workflow/1 格式，可导入 SkillsLab 画布；
- `media/`
- `final.mp4`
- `validate.json`

**模型**（Ark 直连，密钥读 `~/.config/skillslab/ark-api-key`，不打印）：
- 规划和评审：doubao-seed-2.1-pro；
- 画面：Seedream 5.0 Pro（¥0.30/张）；
- 视频：Seedance 2.5 参考模式（720p 15 秒约 ¥22.7，自带同期声）。

## 节点映射
| 节点 | 阶段 | LibTV | MOSS |
|---|---|---|---|
| N0_plan | 分镜计划（LLM） | text | asset.text |
| N1_char | 角色设定图 | image · text2image | gen.seedream |
| N2_scene_S* | 场景图（不含主角） | image · text2image | gen.seedream |
| N3_key_S* | 角色入景关键帧 | image · image2image（角色 + 场景） | gen.seedream + refs |
| N4_seg_G* | 15 秒时间码视频 | video · mixed2video（角色 + 关键帧） | gen.t2v（seedance-2.5）+ refs |
| N4s_pick_G* | 候选选优（`--takes` > 1 时） | 评审 Agent | an.describe |
| N5_compose | 拼接 | video-clip | edit.clip |

## 多候选与自动选优（`--takes N`）
数据里表现好的作品都是“多生成、多淘汰”：点赞前 10% 的作品视频生成中位 24 次，成片秒数 / 生成秒数越低表现越好。所以每段并行生成 N 个候选，再由 `scripts/judge.py` 选出一个：
- **硬指标**：检测到的硬切是否落在计划的镜头边界（±0.75 秒），时长，是否有音轨；
- **单条打分**：每镜抽两帧（中点 + 85% 处）加角色设定图，评审逐镜判断动作和场景是否吻合，再给角色一致性和画风打分；
- **两两对比**：每对候选正反顺序各比一次，两次一致才算赢，否则记平局（抵消位置偏差）；
- **总分** = 0.35×单条 + 0.40×横向 + 0.25×切镜命中；出现字幕或重复角色扣 0.5，没有音轨扣 0.3。
选中的候选进入拼接，评分明细写在 `media/N4s_pick_*.json`。费用随 N 线性增加（15 秒、N=3 约 ¥68）。

## 写提示词的规则（从数据归纳，模板已内置）
- 角色设定图：白底，正、侧、背三视图同基线同缩放，加一张面部特写；不带文字和标注。
- 场景图明确写“不出现主角”，这样一张场景可以复用到多个镜头。
- 关键帧逐张说明每张参考图**锁定什么、忽略什么**，例如“只锁外观，忽略白底和多视图排版”。
- 视频提示词由以下几块组成：
  - 【参考图对应】；
  - 【全局】：画风 + 唯一主角的锁定描述 + 体型；
  - 【分镜】：镜头NN｜t0–t1秒｜景别｜运镜｜场景（参考图N）｜画面｜台词｜音效；
  - 【声音】：只有环境音、音效和台词，不要背景音乐；
  - 【禁止】。
- 每个镜头只安排一个主动作和一个主运镜；台词不超过 12 字；字幕后期再加。

## 已知局限
- 数据里的旅行 vlog 只有 36 个画布，大多不是赛事作品，看不出哪种做法表现更好。这个技能复刻的是常见做法，不是被证明的最优做法。
- Seedance 每次只生成 15 秒，多段之间的角色和光线靠参考图维持，段与段之间没有尾帧接力（每段的尾帧已保存为 `_last.png`，可以接着用）。
- 景点外观由模型凭知识生成，不保证与真实地标一致；要求准确时，在 `spots` 里附上真实照片，作为 N2 的参考。
- 物件当主角（皮夹克、芯片等）：`protagonist.kind` 写“物件 / 物品 / 衣服 / 道具”，或设 `faceless: true`。这时设定图的面部特写会换成材质特写，所有提示词都会加上“没有脸、里面没有人”。不加这个标记时，3D 画风的设定图会给夹克画出一张娃娃脸，而且这张脸会一直带进视频（2026-11-14 实测踩坑）。
