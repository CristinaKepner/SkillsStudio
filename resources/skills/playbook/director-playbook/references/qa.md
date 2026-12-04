# 检查门禁 / QA gate

一致性压力测试、审片清单；映射到 Semantic If / Loop

## 生成式影视通用生产规则 / Cross-repo production rules

触发 / Triggers: 通用规则、production rules

- 写可观察的行为，不写情绪形容词：不说「他很害怕」，写出害怕在身体、镜头和光上的样子。
- 每镜一个主动作、一个主运镜；动作要有可见的起点和可核对的终点，并能在镜头时长内完成。
- 角色/产品的身份描述在每条提示词里原样粘贴，只变动作、地点、机位；参考图声明角色（只锁身份不锁构图）。
- 关键帧是控制点：先用便宜的静帧确认，再花视频预算；Semantic If 只在有真实参考图（已批准定妆照或三视图图片）时才检查身份一致，参考只是文字时改查画面质量或完全不设门禁，否则判官无据可判、整条流水线会停在门禁上。
- 声音分层写（对白/环境/音效/音乐），不写就会被模型瞎补；对白逐字写并按时长控制，超了拆镜不加速；字幕一律后期，提示词里固定「无字幕」。
- 约束写成有针对性的正向描述，不堆长串泛泛的负向词；i2v 只写变化，不复述图里已有的东西。
- 连续三次生成不对就换镜头设计，不再改措辞；修复按成本梯子：改词→改参数→重生成→重做关键帧→v2v→重规划→剪辑里解决→删镜。
- 审片的不是生成者：按实际帧判定，任务成功不等于质量通过；前 3–5 秒要有具体主体的钩子。

- Describe observable behaviour, not mood adjectives.
- One primary action and one dominant camera move per shot, with a visible start and a verifiable end inside the clip.
- Paste the identity descriptor verbatim in every prompt; vary only action, place and camera. Give each reference a role.
- Approve cheap stills before video spend; any edit voids prior approval.
- Sound in layers; dialogue verbatim and sized to the clip; subtitles never in generation.
- Targeted positive constraints over long negative lists; for i2v describe what changes.
- After three failed generations change the shot, not the wording; repair up a cost ladder.
- The reviewer is not the maker: judge frames, not job success; hook in the first 3–5 s.

## zenstory 短剧生产（确认闸与审片） / zenstory drama-skills

触发 / Triggers: 短剧生产、跑图、跑视频、批量执行、审稿、检查连续性、审片退回、run the approved batch、job preview、continuity check、review verdict

- 四步硬闸：有界任务→生成预览→导演看到预览后确认→执行只消费一次确认；任务/提示词/参数/输出任何改动都作废确认；失败重试要新确认。
- 生产者不改源动作：不负责创作提示词、镜头、台词或音色，绝不替换剧本里的动作。
- 每场一句画风、一句光与色温，让整集读起来像一部片；连续性锁逐字粘贴进每条提示词。
- 审片结论分 APPROVE / APPROVE_WITH_NOTES / REVISE / PROVISIONAL，每条问题带位置、证据、影响、要求的修复、负责环节、严重度；技术成功不等于质量通过。

## film-studio 资产护照与压力测试 / film-studio asset passport & stress test

触发 / Triggers: 一致性、不一致、换脸、漂移、压力测试、资产护照、锁定角色、角色在不同镜头、consistency、drift、stress test、asset passport、lock the character、identity lock

- 每个角色/地点/道具一份护照：规范描述句原样使用不缩写，加一张灰底五视图（正、3/4、侧、背、细节）；每种状态变体（湿身、带血）是独立资产。
- 压力测试矩阵：角度 × 景别 × 场景光 × 搭档资产，用便宜的 t2i/i2i 跑，逐项 pass/miss；角色要 10/10 才 locked，miss 不能被平均掉。
- 门禁法则：场景里每个角色、变体、地点、道具都 locked 之前，不能开始生成这场。
- 镜头提示词 15 块：精确人数、逐字描述、米制位置图、首帧站位、单一焦段（只在硬切处换）、镜头当作有质量的物体、0.3–0.8 秒动作拍、持续物理、真实光源、含眼神的表演；风格一句 + 60:30:10 色比。
- 迭代外科式：每版只改一行；10–15 次失败后结构性简化（拆镜、删动作、换角度）。

## Magic Hour AI 媒体审片 / Magic Hour AI media quality review

触发 / Triggers: 审片、质检、质量检查、验收、看成片、哪里不对、quality review、qc、review the output、what's wrong with this clip

- 技术信号（分辩率、帧率、黑场、音量、时长）与人工观看分开记录；身份/动作漂移必须真人审看，脚本只给信号。
- 结论用 pass / fail / unverified 三态，unverified 不等于通过；每条问题附时间戳与证据帧。
- 生成式修改不保证像素级保真；精确裁剪/合成与生成式改画面是两类操作，分开选。
