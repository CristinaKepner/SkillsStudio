---
name: narrative-film
description: 把一部 AI 叙事短片（如 Higgsfield AI 电影节作品《Where Letters Fall》）拆成「叙事模板卡」：幕结构、视角、母题、角色外观、视觉风格、剪辑和声音、可迁移的手法、逐镜拉片表加台词时间轴。可以逐镜重建，验证模板卡的还原度，也可以按同一模板为新 logline 规划分镜。用户想复刻、学习或改编某部 AI 短片的叙事和镜头语言时使用。
---

# narrative-film：叙事短片模板

## 模板卡
模板卡在 `templates/<film>.json`，由 `scripts/reverse.py` 从公开成片反推，包含：
- `logline`：一句话故事
- `structure`：幕结构，带时间和情绪
- `motifs`：母题及其含义
- `characters`：英文外观锁定描述
- `visual_style`：画幅、光线、色调、焦段、质感
- `editing`：剪辑节奏
- `sound`：声音设计
- `production_guess`：根据作品页公开的模型占比推测的制作流程
- `craft_lessons`：可迁移的手法
- `_shotlist`：逐镜景别、机位、主体、动作、场景、光线
- `_dialogue`：旁白与对白时间轴

现有模板：**127 部**，来自 AI 电影节评审 Top 50 和观众选择榜，合计约 17.5 小时。总索引在 `templates/index.json`，每部包含：
- 题材、基调、介质、叙事形式；
- 规范手法类别（自由文本归一成 61 类，类别定义在 `technique_categories`）；
- 时长、镜数、平均镜长；
- 模型占比。

按题材、手法或介质选模板，再读对应的 `templates/<slug>.json`。

示例《Where Letters Fall》（`where-letters-fall`）：5 分 08 秒、40 镜（不含平台片尾）、平均每镜 7.5 秒，2.33:1 画幅；207 次生成、653 credits；模型占比 Seedance 2.5 56%、Nano Banana 2 17%。

## 用法
```bash
cd higgsfield_replicate/skills/narrative-film
python3 scripts/run.py replicate --film where-letters-fall --shots 32,14,35 --execute   # 逐镜重建（约 ¥8 / 5 秒 / 镜）+ 还原度评分
python3 scripts/run.py plan --film where-letters-fall --logline "…" --minutes 2         # 同模板新故事分镜，不花钱
```
批量新增短片的步骤（都在项目根目录运行）：
1. 抓榜单和作品页：`scripts/crawl.py contest --lists top_50,audience_choice`。单部作品用 `crawl.py film <作品页 URL>`。
2. 逐部流水线：`scripts/batch_films.py --workers 14`。下载 480p HLS（校验时长，截断时退回原片）→ 拉片 → 模板卡。
3. 检测平台片尾：`scripts/outro.py`（用项目 .venv 的 python，需要 opencv）。检测到片尾的片子要重新生成模板卡。
4. 打标签和归类手法：`scripts/film_tags.py` → `scripts/film_techniques.py`。
5. 打包：`scripts/build_skills.py` → `scripts/build_page.py`。

## 实测（2026-11-22）
- 逐镜重建时只给文字描述，不给原片画面：
  - #32 信封飘落 3/5
  - #14 男孩与漫天信封 3/5
  - #35 含泪特写 4/5
- 动作还原好（4–5），光线和色调偏差大（3）。下一步应把模板卡里的 `palette` 和 `lighting` 量化，比如取原片的色卡。
- 写实儿童的背影和眼部特写参考图被 Seedance 接受了。真人检测不是看到写实人物就拒。
- 末镜那段 1–2 秒的「红色水晶怪物 vs 黑甲武士」画面不是作者的内容，是 Higgsfield 给处理过的社区视频统一追加的平台片尾，127 部里有 102 部都有。`scripts/outro.py` 用感知哈希检测，模板卡、拉片表和台词都已剔除。
