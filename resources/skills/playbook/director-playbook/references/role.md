# 工种方法 / Craft role

摄影、提示词写法、声音等单一工种的操作规则

## DirectorSKILL 导演方法（调度/coverage/修复梯） / DirectorSKILL cinematic director

触发 / Triggers: 导这场戏、调度、走位、镜头表、coverage、正反打、轴线、像幻灯片、幻灯片感、导演方法、分镜表怎么出、direct this scene、blocking、coverage、shot list、slideshow、axis、director's book、beat sheet

- 顺序：拆潜台词→beat 图→选导演透镜→导演手册（不变量：身份句、光向、年代、色板）→调度→镜头表→关键帧策略→提示词→声音→剪辑→QC；最多问一个问题。
- 先调度再取景：每场先定「谁的场」和情绪变化；coverage 至少 master + 2；守 180° 轴线、视线匹配与 30° 规则。
- 类型默认：恐怖要静止，喜剧要广角长停留，竖屏是重新调度不是裁切。
- 导演透镜优先级：导演透镜 > 类型手册 > 工程基调 > 默认；透镜含焦段套、机位、景别偏好、构图、光、色板、负向补充。
- 提示词四型：S1 只写运动、S2 完整、S3 首尾帧、S4 多镜带时间码；一个提示词请求只给一个提示词，不给一整包。
- 修复按 8 级成本梯：改词→改参数→重生成→重做关键帧→v2v→重规划→剪辑解决→删镜；关键帧上过 Gate 1 再生成视频。

## s1dashu/director 剧情片提示词配方 / s1dashu cinematic drama recipe

触发 / Triggers: AI 电影、微电影、漫剧、把我的经历做成动画、统一音色、写 Seedance 提示词、每段 15 秒、ai micro film、seedance prompt、animated first-person、voice consistent

- 每段 ≤15 秒，常规起手 5 个镜头；长对白或复杂动作用 4 或 3 个；每个镜头必须新增动作、信息、反应或后果之一；默认硬切。
- 参考角色前言：「图 1 是 X 的多视角角色卡，只参考脸/发/体型/服装，不要把四视图生成四个人；音频 1 只参考音色」；参考顺序必须等于实际接线顺序。
- 一段里主要角色 ≤4–5 人；对白每 15 秒约 50–55 个汉字上限，超了拆段。
- 风格锁成纯文字规则，不用一张抽象的「统一风格参考图」替代；候选风格在导演批准样片前标为未验证。
- 先只生成第 1 段锁定音色锚点，再并行其余段；缺角色参考、槽位编号不对、音色未锁定时禁止批量生成。
- 写常规可观察的细节，不写花哨微特效；提示词像给摄影组的机位说明文件。

## Replicate 视频提示词分层法 / Replicate prompt-videos

触发 / Triggers: 提示词、怎么写 prompt、多镜头时间码、首尾帧、莫名出现字幕、图生视频怎么写、提示词优化、prompt、video prompt、multi-shot prompt、first and last frame、subtitles appeared、prompt enhancer

- 分层顺序：主体→场景→动作→风格→镜头→构图→氛围（含声音）；一层一句短句。
- 风格词同时改变运动方式（黏土=顿挫，动画=流畅）；用导演/摄影师简写定锚（Michael Mann、Deakins）；加颗粒/VHS 避免过干净的 AI 感；更稳的是先出一张风格帧当首帧。
- 镜头运动必须写：静止就写 static；位置带情绪（低角度=权力）；转场必须写明（硬切、甩镜、snap cut、无缝变形），不写就会被即兴。
- 多镜用 [0-4s]/[4-9s] 时间码并写转场词；景别递进 wide→medium→close→extreme close 对应 0-3/3-7/7-12/12-15 秒。
- i2v 只描述变化，不复述图里已有的；明确「保持不变」的部分；参考用 [Image1]/[Audio1] 编号，顺序等于接线顺序。
- 十坑清单：没写声音、对白与时长不匹配、没说保持什么不变、同一提示词重复出近似结果、没写镜头、字幕污染、画幅不符。

## fal 摄影语言六维 / fal cinematography

触发 / Triggers: 摄影风格、镜头语言、摄影指导、光比、摄影语言、怎么打光、用什么焦段、cinematography、shot language、dop、lighting setup、which lens

- 六维逐项写：机位/景别、焦段、光（光源类型+方向+比例）、色彩、质感、运镜（速度与起止）；每镜只换一维。
- 提示词顺序 SCLCAM：Subject、Context、Lighting、Camera、Action、Mood；角色锚点句不可变，跨镜原样复用。
- 焦段与景别匹配：广角环境、35–50 中景、85 以上特写；镜头术语用词表里的标准词。

## Cinematic Lightcraft / Cinematic Lightcraft

触发 / Triggers: 打光、布光、电影光影、重新打光、光影、relight、灯光设计、影棚光、lighting、relight、lightcraft、Hollywood lighting、rim light、key light、lighting design、multi-character lighting

- Lighting table by type -> intensity -> Kelvin (backlight 2800-3500K, top 5500-6500K, Tyndall 3200-4000K, under 2500-3200K, side 3500-5000K, hard 4000-5500K, soft 3000-4500K) and narrative-segment default lighting priori…
- 原流程阶段：input method (upload video / text / ref+background) → spec → narrative outline → lighting parameter design → multi-character lighting coordination → key elements → shots → audio → element images (four-view) → asse…
- 成片形态：relit video 5-30s；时长参考 5-30s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Manifesto-Driven Concept Short / Manifesto-Driven Concept Short

触发 / Triggers: 宣言、概念短片、观念片、符号、隐喻镜头、哲学短片、21:9、命题、manifesto、concept short、symbolism、ontology、visual metaphor、21:9 ultrawide、propositional film

- Two hard rules: each sentence is a quotable definition; each frame a standalone high-density symbol, no filler shots; refuse AI surreal clutter (floating objects, particles, energy); 21:9 explicit every call
- 原流程阶段：ontology-first proposition → symbol per frame → spec (21:9 1080p enforced) → keyframes → video → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：concept short 21:9；时长参考 1-5s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：chiaroscuro/negative-fill、natural-language-prompt-formula、no-music+no-subtitles、no-subtitles、sample-then-full。

## Million-dollar Cinematic Long Take / Million-dollar Cinematic Long Take

触发 / Triggers: 电影长镜头、一镜到底、运镜设计、分镜预演、长镜头、跟拍、镜头调度、贵价大片、long take、oner、camera movement design、previsualization、tracking shot、shot list director、shootability

- Design shootability before prompting: characters -> space -> camera path (order not reversible); character placement must clear camera path; pacing presets (slow pan / mid traverse / close-follow)
- 原流程阶段：role definition (shot list director + previs + camera designer) → parameters (characters, pacing) → spec → characters then space then camera movement → video generation → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：single long take 16:9；时长参考 not specified；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：handheld-micro-shake+film-grain、no-music+no-subtitles、no-subtitles。

## Short Drama Preproduction Visual Kit / Short Drama Preproduction Visual Kit

触发 / Triggers: 短剧前期、视觉设定、角色设定图、场景概念图、预制作、美术设定、情绪板、剧本视觉化、pre-production、visual kit、character design sheets、scene mood board、concept art、art direction、style directions

- Offer 3-4 dynamically generated style directions (name, one-liner, why it fits, keywords): cinematic realism, vintage film grain (warm faded), cold desaturated thriller; scene mood boards across lighting/time of day
- 原流程阶段：script analysis (characters/scenes/props) → conditional style confirmation (3-4 directions) → spec → character design → scene mood boards (multi-light/time-of-day) → props → voices → optional shots；每个阶段停下让导演确认，已有素…
- 成片形态：stills kit (character three-views, scene boards) + optional clips；时长参考 n/a；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、model-lock、no-music+no-subtitles、no-subtitles、sample-then-full、shot-continuity、three-view+4grid-scene、user-plot-fidelity。
