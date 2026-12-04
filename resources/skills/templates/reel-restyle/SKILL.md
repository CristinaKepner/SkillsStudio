---
name: reel-restyle
description: 按 Higgsfield Shorts Studio 的 92 个爆款短视频模板（口播、教程演示、旁白故事、清单体等，竖屏 15–60 秒）为新 topic 和角色生成短视频：脚本分镜 → Seedream 关键帧 → Seedance 2.5 → 听写对齐字幕 + 花字/标签/文字卡图形层。也能用预设自带的 topic、脚本和角色复刻，并与 Higgsfield 成片对比。用户想要「像某个爆款 Reels/TikTok 那样做一条」「用这个模板批量出片」「复刻 Higgsfield Shorts Studio 预设」，或要把同一 brief 套到多个短视频模板时使用。
---

# reel-restyle：短视频模板迁移

## 这个技能从哪来
- 数据：Higgsfield Shorts Studio 全部 92 个公开预设，官方 40 个、社区 52 个，来自站点自己调用的公开 CMS 接口。每个预设包含：
  - 原爆款视频（Instagram）
  - Higgsfield 风格迁移成片
  - 角色图
  - topic，官方预设还有脚本
- 每条视频都拉过片：镜头切分、逐镜视觉描述（景别、机位、字幕样式、图形）、qwen-omni 听写和声音描述。
- 再对比原视频和 Higgsfield 成片，提炼出「换 topic 或角色也不变」的部分，写成**模板卡**：`templates/<slug>.json`。
- Higgsfield 的「风格迁移」做法是：保留原爆款的**脚本套路**（比如「反常识钩子 → 顿悟 → 四根支柱 → 金句」）和视觉包装，再按新 topic 重写脚本。
- 模板分布：口播 49、教程演示 18、旁白故事 14、清单体 8，其余零星。所以用**一个引擎**加参数就能覆盖全部，没有为每个视频单独做 skill。

## 选模板
读 `templates/index.json`。每条包含 archetype、format、时长、播放量、是否有脚本、结构套路，已按播放量排序。完整模板卡在 `templates/<slug>.json`，字段有：
- `structure_pattern` 结构套路
- `beats` 节拍及时长占比
- `script_rules` 脚本规则
- `words_per_minute` 语速
- `editing` 剪辑节奏
- `camera` 机位
- `character_usage` 角色出镜方式
- `settings` 场景
- `captions` 字幕
- `graphics` 图形
- `audio` 声音
- `prompt_snippets` 提示词模板
- `higgsfield_transfer`：Higgsfield 相对原视频保留和改动了什么
- `difficulty` 复刻难度

## 用法
```bash
cd higgsfield_replicate/skills/reel-restyle
# 只出计划（脚本 + 分镜 + 字幕样式），不花钱
python3 scripts/run.py --template better-snack-combos --topic "…" --character me.png --lang "中文（普通话）" --duration 30
# 生成（720p 竖屏，约 ¥23 / 15 秒）；--retry-subs 1：模型自带烧录字幕的段自动重生成一次
python3 scripts/run.py --resume ../../skill_runs/reel-restyle/<run> --execute --max-cost 50 --retry-subs 1
# 没有角色图：用文字描述生成；--style 覆盖模板的画面介质（如 3D 动画）
python3 scripts/run.py --template <slug> --topic "…" --character-desc "…" --style "stylized 3D animated character…"
# 复刻：用预设自带的 topic、脚本和角色图
python3 scripts/run.py --template <slug> --replicate --duration 30 --execute
# 只重做后期（字幕 + 图形层），不花生成费；--redesign 重新设计图形层
python3 scripts/run.py --resume <run> --recompose [--redesign]
# 与 Higgsfield 同模板成片对比：结构指标、逐项还原度（正反两序平均）、4 选 1 盲选模板、质量
python3 ../../scripts/compare.py --tag=final ../../skill_runs/reel-restyle/<run>
```
批量应用时，同一个 brief 对多个模板各跑一次。角色图先生成一次、各条共用，示例见 `examples/brief_calm_apartment.json`。

## 节点
| 节点 | 做什么 | 模型 |
|---|---|---|
| N0 plan | 模板卡 + topic → 脚本、≤15 秒分段的时间码镜头、字幕样式；复刻模式按语速截取完整句子 | doubao-seed-2.1-pro |
| N1 character | 用给定角色图，或从描述生成竖版角色设定图 | Seedream 5.0 Pro |
| N2 keyframes | 每个场景一张「角色入景」关键帧 | Seedream（角色参考） |
| N3 segments | 参考图模式出片，时间码镜头，台词同期声，禁止画面文字（中英双语） | Seedance 2.5 |
| N3q QA | 每段抽 3 帧，检测模型自带的烧录字幕；`--retry-subs` 控制重生成 | doubao 视觉 |
| N4 compose | 拼接 → qwen-omni 听写对齐 → ASS 字幕（模板字号、颜色、位置、强调词；中文按分句） | ffmpeg / libass |
| N4b graphics | 按模板卡 `graphics` 设计标题花字、手绘标签框、整屏纯色文字卡（OFL 字体在 `fonts/`） | doubao + ASS |

## 已知限制（2026-11-22 实测）
- **写实真人参考图会被拒**：Ark 上的 Seedance 会以 `InputImageSensitiveContentDetected.PrivacyInformation` 拒收写实人像参考图。引擎遇到后会退回纯文本生成，只靠文字锁外观，角色一致性会下降。不要试图通过处理图片绕过检测。可行的做法：
  - 用风格化角色（3D、插画），参考图正常可用，一致性 5/5；
  - 换一个允许授权人像的模型或通道。
- **快切模板还原不了节奏**：平均镜长 < 2 秒的模板（比如穿搭模板，16 镜、平均 1.9 秒），Seedance 在 15 秒一段里切不出那么多镜。
- **中文台词常带烧录字幕**：中文台词时 Seedance 常自带烧录字幕。双语禁令加 QA 重生成能清掉，但 QA 偶有误报。
- **图形层是近似**：ASS 做不出手绘动画质感；标签偶尔会压到脸上。
