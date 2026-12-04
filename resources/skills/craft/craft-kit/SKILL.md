---
name: craft-kit
description: 工艺技能（craft-composition / camera / lighting / material / motion / timing / transition）的执行与验收引擎。要按某张工艺任务卡真正生成图片或视频、跑自动验收（切点、运镜方向、结构保持、光照变化、首尾帧匹配、运动能量、VLM 逐条验收），或导出运行轨迹时使用。只在用户批准花钱后加 --execute。
---

# craft-kit：任务卡执行与验收

被 7 个工艺技能依赖。任务卡在各技能的 `tasks.json`，引擎自动找同级目录里的 `craft-*`。

## 命令

```bash
python3 scripts/run.py --list                                  # 已安装技能里的全部任务卡
python3 scripts/run.py --task cam.single-move                  # 干跑：打印每一步的提示词、参考图、MOSS 节点和报价，不花钱
python3 scripts/run.py --task cam.single-move --execute --max-cost 10    # 用户批准后才执行
python3 scripts/run.py --task light.relight --case my_case.json --execute   # 自己的参数（键名同卡里的 test）
python3 scripts/run.py --task cam.single-move --check-only     # 只重跑验收
```

验收需要 `numpy`、`opencv-python-headless`、`ffmpeg`；生成需要 Ark 密钥（`$ARK_API_KEY_FILE` 或 `~/.config/skillslab/ark-api-key`，不打印、不写入日志）。
在 DirectorX 里不要直接调用：DirectorX 的生成必须走画布，由用户在 app 里批准（Director 规则）。这时只用任务卡的规则、模板和画布配方建图。

## 产物

运行目录 `$CRAFT_RUNS/<任务 id>/`（默认 `libtv_batch4_analysis/skill_runs/craft/fox-bookstore/`）：
- `trace.json`：`craft_trace/v1`，逐节点记录提示词、输入、模型、MOSS 节点、LibTV 模式、任务 id、费用、耗时，以及验收结果和人工结论（`verdict.human`）。
- `checks.json`：自动验收结果；`pass: null` 表示检查没能运行，不算通过。
- `media/`：输入和输出。

## 自动验收

| 检查 | 量什么 | 默认阈值 |
|---|---|---|
| `no_cut` / `cut_hits` | ffmpeg 场景切换检测；计划切点命中 | 0 个切点 / ≥2/3 命中（±0.5 秒） |
| `flow_move` | 全局光流相似变换的累计缩放与平移 → 推 / 拉 / 摇移 / 升降 | 与卡里的期望运镜一致 |
| `camera_follow` | 结果与灰模参考视频的逐段运动相关（校准中：灰模背景低纹理，光流不可靠，首测把跟随良好的结果判为 r=0.43） | r ≥ 0.5 |
| `structure_keep` | 底图与改写图的边缘 F1 | 改光 0.45，换材 0.40 |
| `light_shift` | LAB 亮度与 b*（冷暖）变化方向 | 与目标一致 |
| `frame_match` | 首帧更像图1、尾帧更像图2（SSIM 差） | ≥ 0.15 |
| `motion_energy` | 运动幅度曲线：蓄力低谷 → 发力峰 | 峰 ≥ 2 倍谷 |
| `judge` | doubao-seed-2.1-pro 看帧，按卡的“目标效果”逐条判 yes / partial / no | ≥ 0.67 |
| `subject_cell` | VLM 框出主体 → 九宫格 | 等于卡里的目标格 |

阈值是 2026-11-19 首轮实测后的经验值；不过的项是给人复核的标记，不是最终结论。
