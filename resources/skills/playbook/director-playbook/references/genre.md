# 题材形式 / Genre / format

广告、短剧、vlog、解释片、代码渲染…；决定时长、画幅、结构

## AI 短剧一站式生产 / AI short drama one-stop

触发 / Triggers: 短剧、竖屏、连续剧、一集、每集、反转、霸总、穿越、漫剧、short drama、vertical drama、episode、micro drama、web series

- 开工前确认三件事：当前进度（从零还是已有产出）、已有资产（剧本/分镜/概念图先上传绑定，不重做）、输出语言。
- 先从剧本抽角色、场景、关键道具并判定类型，再写全局参数（画幅默认 9:16、目标时长、画风基调、语言）。
- 登记所有关键元素，把剧本拆成有序镜头表，并规划 BGM 与旁白层；先出角色设定图与场景概念图再出镜头。
- 短剧节奏：前 3 秒钩子，每 15–20 秒一个信息增量或反转；对白镜头用正反打，台词逐字写进镜头。

## 产品广告 / TVC / Product commercial

触发 / Triggers: 广告、TVC、产品、宣传片、带货、电商、新品、卖点、品牌片、commercial、advert、ad spot、product video、promo、brand film、tvc

- 产品是唯一英雄：先锁产品参考图（导演批准后随每个镜头自动携带），已提供的素材直接绑定，不重新生成。
- 结构：钩子→问题/场景→产品登场→细节微距→使用场景→英雄镜头+标语；每镜 3–5 秒；最后留 1 秒 hero frame。
- 产品在微距、手部接触和英雄镜头里都不能变形，标志与屏显文字用引号逐字写明；需要锁首帧的镜头先出一张关键帧。
- 光写明主光方向与反射控制（哑光/高光材质分别写），背景单一主色；摄影语言用具体术语（macro, slow push-in, top-down）。
- 元素图→（可选关键帧）→镜头视频→音轨→合成，每阶段确认。

## 治愈系 AI vlog / Cozy AI vlog

触发 / Triggers: vlog、日常、治愈、探店、一天、生活记录、慢生活、vlog、daily life、cozy、day in the life、slow living

- 先锁全局参数：主题方向、美术风格、色板、光线偏好、画幅（默认 9:16）、是否系列及集数、语言；之后所有阶段以此为锚。
- 关键元素：主角（含服装变体）、所有场景、关键道具；先出主角与服装变体参考图、再出各场景背景图，再逐镜生成（同时引用角色+场景图）。
- 镜头碎片化：每段 3–5 秒，半主观/第一人称视角，手持微晃，自然光，贴近生活物件；旁白口语化，BGM 轻松。

## 代码渲染动效（Opus 5.5 视频索引） / Code-rendered motion (awesome-opus5-5-videos)

触发 / Triggers: 代码视频、动效、动态图形、信息图、数据可视化、爆款动画、html 动画、片头动画、motion graphics、kinetic typography、code-rendered、html animation、data visualization、explainer animation、flythrough

- 一镜一个想法；先分析音乐（tempo、节拍网格、drop），每个切点落在重拍上。
- 画面状态是时间的纯函数 seek(t)：禁 CSS 动画和定时器，逐帧录制才确定；亚帧混合做运动模糊。
- 克制清单：禁冲击波环、粒子爆发、RGB 分离、镜头光晕、网格地面、弹性缓动。
- 渲染前抽 20 帧以上检查杂乱与重叠；产品类必须用真实截图，不用占位卡。
- 在画布里用 HTML 节点承载画面，window.film.frame(t) 驱动时间；用索引脚本按关键词/类别找参考并注明出处。

## 口播风格动画（7 套风格卡） / dashi-animationstyle

触发 / Triggers: 口播、口播动画、立体卡通、剪纸、复古报刊、扁平流程图、手绘笔记、talking head animation、voiceover animation、paper cut、flat flowchart

- 适合 15–60 秒已有口播：先用风格问卷选 7 套风格卡之一，分镜与 3 张静帧确认后再逐帧出片。
- 每 2–3 秒画面要有新变化；风格词典 27 类按名引用。

## Vox 式拼贴解释片 / vox-director explainer

触发 / Triggers: 解释片、科普、新闻解读、拼贴、Vox 风格、知识解说、explainer、vox style、collage explainer、news explainer

- 节拍由 beats.json 驱动：先定叙事弧（14 类可选），再风格确认→画面→配音→音乐→字幕→合成。
- 画面的「样子」诞生在出图那一步：先做风格 bake-off 选一种，再批量；拼贴 = 档案图 + 高亮框 + 文字卡。

## 产品界面动效（video-shotcraft） / video-shotcraft product motion

触发 / Triggers: 产品截图、界面动效、UI 动画、SaaS 宣传、功能演示、软件宣传片、product demo、ui animation、saas promo、feature walkthrough、screen recording

- 从产品设计系统提取视觉规则（字体、色板、圆角），真实界面截图不用占位；流程：截图→分镜→卡拍→渲染→独立终检。
- 每镜一个运动；关键信息出现后要有停留时间；审片人独立于制作人。

## A Bite of China - Aesthetic Short Film / A Bite of China - Aesthetic Short Film

触发 / Triggers: 舌尖上的中国、美食纪录片、美食、烹饪、食材、烟火气、特写、中式美食、厨房、A Bite of China、food documentary、cooking、culinary、macro food、steam、ingredient、street food

- 15s group = first 3s visual hook (macro ingredient / rising steam) + remaining 7s climax; smoke/steam atmosphere; 6:3:1 light-to-dark ratio; seamless transitions
- 原流程阶段：food DNA analysis → plot directions (3) → 15s shot table → media generation → audio layers → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：food documentary 15s x N；时长参考 15s per shot-group；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：15s-table-head-to-tail、3s-hook/7s-climax、6:3:1-color。

## A Cat’s Workday / A Cat’s Workday

触发 / Triggers: 猫咪上班、猫打工、萌宠职场、宠物拟人、猫咪职业、猫咪日常、程序员猫、咖啡店猫、cat workday、cat office、anthropomorphic pet、pet career、cat vlog、cute pet comedy、workplace cat

- Career-trope library (programmer/designer/cafe/convenience/office cat), 15s table shots with 3s hook + 7s climax, head-to-tail linking, character identity protection
- 原流程阶段：planner questioning + confirmation → career direction → career trope library → 15s table shot list → spec → storyboard register → generation → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：anthropomorphic pet comedy 30s+ (15s tables)；时长参考 15s tables, ~30s+；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：15s-table-head-to-tail、3s-hook/7s-climax、ip-likeness-avoidance、no-subtitles。

## Ancient Doting Romance Short Drama / Ancient Doting Romance Short Drama

触发 / Triggers: 古装甜宠、古风言情、古偶、甜宠剧、宫廷、古装短剧、谈恋爱、霸总古装、costume romance、ancient romance、sweet drama、period drama、xianxia romance、c-drama、historical love

- Sweet-romance beat design (first encounter, misunderstanding, escalating tension), mandatory pause after each milestone, 8-15s shots
- 原流程阶段：script source confirmation → script review → character and background setup → scene images → video production (8-15s shots) → assembly → music；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：costume romance short drama 90-120s；时长参考 1.5-2 min (10-14 shots)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、no-subtitles、shot-continuity、user-plot-fidelity。

## Animated Dance MV / Animated Dance MV

触发 / Triggers: 动漫舞蹈、舞蹈MV、二次元舞蹈、虚拟偶像、动画MV、跳舞、舞蹈视频、编舞、animated dance、dance MV、anime dance、choreography、beat sync、idol dance、vertical dance video

- Beat-based 15s choreography tables, uploaded music is sole beat track (never replace), full-body reference first, 3s hook/7s climax pacing
- 原流程阶段：prerequisites (main character image required) → music strategy (upload or lyrics_to_song) → MV creative direction → choreography outline → official shot list (15s tables) → full-body reference → segment generation…
- 成片形态：dance MV 9:16, 15s segments；时长参考 15s segments, 30s+；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：15s-table-head-to-tail、3s-hook/7s-climax、anchor-frame、no-subtitles、shot-continuity、user-plot-fidelity。

## Artisan Crafting: Creation Process Short Film / Artisan Crafting: Creation Process Short Film

触发 / Triggers: 手工制作、匠人、制作过程、工艺、手作、过程视频、倒推、制作过程短片、crafting process、artisan、handmade、making of、process video、reverse generation、time-lapse craft、3-layer color scheme

- Reverse-generation trick: make the finished-product anchor frame first and use it as reference_image for earlier process frames; 1-2s rapid process cuts; 3-layer color scheme
- 原流程阶段：spec (creation_type, 3-layer color scheme) → storyboard → anchor image for final shot → reverse-generate preceding start frames → shot videos → BGM → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：craft process short 30-60s；时长参考 30-60s (1-2s shots)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、no-subtitles。

## Avatar Product Ads / Avatar Product Ads

触发 / Triggers: 数字人带货、口播广告、数字人、产品口播、UGC广告、手机自拍风、带货视频、avatar ad、digital human、product ad、UGC、talking head、selfie style、presenter、Omnihuman

- Smartphone front-camera realism, clean lighting, voice identity/tone matched to in/out points
- 原流程阶段：spec (Nano Banana + Omnihuman 1.5) → storyboard → element images → key frame → voiceover+BGM → final shot → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：avatar product ad 15s 9:16；时长参考 15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：lip-sync/dialogue-attribution、video-prompt-dimensions。

## Botanical Documentary Short / Botanical Documentary Short

触发 / Triggers: 植物纪录片、植物、自然纪录片、国家地理、微距植物、生长、药用植物、科学纪录片、botanical documentary、plant growth、nature documentary、National Geographic、macro botany、time-lapse plant、science doc

- Botany_Spec with anatomical features, color arc and HSL ranges; National Geographic realism; macro/time-lapse language
- 原流程阶段：spec → plant analysis -> Botany_Spec.md (anatomy, color arc, HSL ranges) → storyboard → media generation → narration/BGM → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：science documentary 45s (3x15s)；时长参考 45s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Classic Anime OP/ED Maker / Classic Anime OP/ED Maker

触发 / Triggers: 动漫OP、动漫ED、片头曲、片尾、主题曲MV、90秒OP、番剧OP、动画片头、anime OP、anime ED、opening、ending credits、title sequence、theme song、TV anime intro

- Phase-timed OP structure (high-energy montage 3-18s), orbiting-camera suitability checks for references, handheld micro-shake, 5s/3s pacing, climax rules
- 原流程阶段：parameters (OP/ED, 90s, narrative mode) → spec → storyboard + audio layers → bind references → ED credits confirmation → shots with 3-18s fast-cut montage phases → SFX/credit subtitles → assembly；每个阶段停下让导演确认，已有素材先…
- 成片形态：anime OP/ED 90s；时长参考 90s (5s shots)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：handheld-micro-shake+film-grain、ip-likeness-avoidance、no-music+no-subtitles、no-subtitles、sample-then-full、shot-continuity。

## Classic Broadway-Style Video / Classic Broadway-Style Video

触发 / Triggers: 百老汇、音乐剧、舞台剧、歌舞、爵士、福斯、舞台表演、剧院、Broadway、musical、Fosse、stage show、jazz hands、proscenium、Technicolor、spotlight

- Era taxonomy: Golden Age (Technicolor, symmetric, spotlight/wash), Fosse Modern (bowler hats, angular spotlight, B&W/red), Contemporary; five-dimension reference analysis
- 原流程阶段：spec (era, letterbox) → storyboard → bind references → element images → video → music/lyrics_to_song → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：stage musical video 60-80s；时长参考 60-80s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Collage Animation (Script-Driven) / Collage Animation (Script-Driven)

触发 / Triggers: 拼贴动画、剪纸动画、观点视频、知识短视频、视觉隐喻、文案转动画、拼贴风、collage animation、paper cutout、visual pun、explainer、script to animation、flat color background、metaphor

- Viewpoint -> visual pun (e.g., clock with wings), flat solid-color background, no depth of field / gradients
- 原流程阶段：script analysis and viewpoint selection (3-5 visual puns) → spec → storyboard + still frames → animation → final assembly → scalable reuse；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：collage explainer 6-10s clips；时长参考 6-10s per clip；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-subtitles。

## Creative Brand Logo Video / Creative Brand Logo Video

触发 / Triggers: logo视频、品牌logo、logo动画、品牌片头、Logo创意、logo场景融合、品牌标识、logo video、brand logo、logo animation、logo reveal、brand intro、logo integration、logo in scene

- Preserve logo curves/signature colors/glyphs in scenes; image/video model aspect-ratio intersection logic (9:16 and 16:9)
- 原流程阶段：logo analysis (shape/color/text/font) → spec (aspect compatibility) → 6 creative scene designs → scene images → videos (Kling 3.0 Omni) → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：logo reveal 3-5s x 6 scenes；时长参考 3-5s each；单镜不超过所选模型上限，超了先拆拍。

## Cyber-Megastructure: Hard Sci-Fi Short Film / Cyber-Megastructure: Hard Sci-Fi Short Film

触发 / Triggers: 赛博巨构、硬科幻、巨型建筑、科幻短片、尺度对比、赛博朋克、未来城市、宏大科幻、megastructure、hard sci-fi、cyberpunk、scale contrast、giant structure、sci-fi short、4K 24fps、ice blue gold palette

- Physically motivated light only (no psychedelic fog or non-physical glow), giant vs. small scale disparity, ice-blue/warm-gold palette, handheld rules (19 mentions)
- 原流程阶段：spec (4K, 24fps, palette) → asset analysis → storyboard → key elements → shots → audio (BGM, VO, narration) → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：hard sci-fi short 45-60s；时长参考 45-60s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：handheld-micro-shake+film-grain、no-music+no-subtitles、no-subtitles、shot-continuity、user-plot-fidelity。

## E-commerce Product Visual Suite / E-commerce Product Visual Suite

触发 / Triggers: 电商主图、详情页、产品图、商品图、白底图、电商视觉、产品摄影、淘宝主图、电商套图、套图、主图、白底、产品视觉套图、e-commerce、product images、main image、detail page、product photography、white background、HSL color arc、listing images、product shots、hero image

- Product geometry preservation (aspect, curvature, taper), platform aspect ratios 1:1/3:4, no subtitles; static only
- 原流程阶段：analyze product → Ecom_Product_Spec (HSL arc) → shot list (3 main + 6-8 detail) → product asset tag registration → image generation；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：static image suite: 3 main + 6-8 detail images；时长参考 n/a (stills)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：chiaroscuro/negative-fill、natural-language-prompt-formula、no-subtitles。

## Eastern Aesthetic Ambience Video / Eastern Aesthetic Ambience Video

触发 / Triggers: 东方氛围、国风氛围、月夜、古风意境、纯音乐可视化、竖屏氛围、古风、eastern ambience、moonlit night、guofeng、music visualization、atmospheric visuals、no plot、ancient Chinese scenes、particles

- Atmosphere-first, no plot or personas; moonlight ambient soft light; transitions by light/particle fades
- 原流程阶段：intent confirmation (pure atmosphere vs music visualization) → storyboard → generation → transition via light/particles；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：vertical atmospheric loop 9:16；时长参考 not specified；单镜不超过所选模型上限，超了先拆拍。

## Epic Giant Monster Disaster Film / Epic Giant Monster Disaster Film

触发 / Triggers: 怪兽、巨兽、灾难片、哥斯拉、环太平洋、怪兽电影、巨物、机甲怪兽、kaiju、giant monster、disaster film、Pacific Rim、MonsterVerse、scale、low-angle、delayed reveal

- Kaiju language: gargantuan scale, low-angle worship shot, size reference, weather atmosphere, delayed reveal, 35mm anamorphic, teal-orange/desaturated; default 2.39:1
- 原流程阶段：model/tool selection → collect info → asset analysis → storyboard → media generation → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：kaiju short 30s-5min；时长参考 8-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：handheld-micro-shake+film-grain、ip-likeness-avoidance。

## Fantasy Comic Style: Action Sequence Upgrade / Fantasy Comic Style: Action Sequence Upgrade

触发 / Triggers: 玄幻漫画、打斗升级、战斗场面、漫改、动作升级、国漫、玄幻短剧战斗、漫剧打斗、fantasy comic、action upgrade、fight scene、continuity ledger、combat spatial anchor、donghua fight、power system

- Continuity Ledger: each shot starts from previous shot's end state (position, pose, weapon, damage, debris); mid-high brightness, low-mid saturation, warm/cool balance; regeneration must not alter locked core
- 原流程阶段：scenario detection (0-1 / semi-finished) → spec → storyboard with continuity ledger → shots → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：fight sequence upgrade 30-60s；时长参考 30-60s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-subtitles、shot-continuity。

## Fashion Showcase Video / Fashion Showcase Video

触发 / Triggers: 服装展示、时装秀、穿搭、走秀、服装视频、T台、街拍、衣服展示、fashion showcase、runway、lookbook、clothing video、street style、fabric motion、outfit、model walk

- Fabric dynamic physics (silk float vs wool stiff) drives camera movement; runway = dramatic light/minimal background/restrained gait; 6-grid preview
- 原流程阶段：lock shooting style (runway vs lifestyle) → clothing analysis (fabric, color, drape physics) → clothing/character design → scene candidates + empty scene images → asset binding + 6-grid storyboard preview → video …
- 成片形态：fashion video 15s 9:16；时长参考 15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：chiaroscuro/negative-fill、no-music+no-subtitles、no-subtitles。

## First-Person POV Short Film (General) / First-Person POV Short Film (General)

触发 / Triggers: 第一人称、POV、主观视角、第一视角短片、手部入镜、沉浸、恐怖第一视角、纪实第一人称、first-person POV、subjective camera、hands only、anti-lottery gate、POV iron law、found footage、wet cold realism

- POV Iron Law: camera is protagonist's eyes, only hands/shoes/reflections visible; gaze origin -> trigger -> gaze shift -> hand action; per-clip QC and anti-lottery gate
- 原流程阶段：spec → asset images (hands/props/scenes, no protagonist face) → grid overview → shot list confirmation → per-clip anti-lottery gate → QC → music/narration → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：POV realistic short 5-10s shots；时长参考 5-10s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、lip-sync/dialogue-attribution、no-subtitles、sample-then-full、shot-continuity、user-plot-fidelity。

## GTA 6 Life Demo / GTA 6 Life Demo

触发 / Triggers: GTA、侠盗猎车、开放世界、游戏风格、第三人称游戏、真人转GTA、街头犯罪、UE渲染、GTA、open world、third-person game、UE render、game trailer、photo to game character、Vice City、crime vlog

- Recipe-based shots (one-take life slice / chase-fight / stunning high-frequency); 11 handheld mentions; only borrow visual grammar, no logos/UI/plates
- 原流程阶段：spec + legal guardrails → key elements from user photo → single-shot one-take recipe → multi-cut event recipe → high-frequency shot recipe → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：game-trailer style clip 30-60s；时长参考 5-12s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、no-music+no-subtitles、no-subtitles。

## Game Demo Video Designer / Game Demo Video Designer

触发 / Triggers: 游戏演示、游戏宣传片、游戏Demo、UI交互、游戏预告、游戏视频、NPC对话、game demo、game trailer、UI interaction、character select、NPC dialogue、gameplay video、3x15s

- Three-part 15s structure: system interaction & awakening (login/character select), narrative interaction (NPC), then payoff; 0-3/3-10/10-15s timing
- 原流程阶段：style setting → spec → storyboard → three-part script (A system / B narrative / C ...)；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：game demo 3 x 15s；时长参考 45s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：shot-continuity。

## Hand-Drawn Style Travel VLOG / Hand-Drawn Style Travel VLOG

触发 / Triggers: 手绘旅行、手账风、旅行vlog、贴纸风、拼贴手绘、旅游、手绘风格、hand-drawn travel、sticker collage、travel vlog、illustrated vlog、scrapbook、journal style

- 6-node travel narrative structure; extract tone/lighting from travel photos as fixed keywords; depth/leading-line composition
- 原流程阶段：spec (sticker style, tone keywords) → asset reuse check → storyboard (6-node narrative, 4-8 shots) → character full-body image → scene images → start frames → BGM → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：travel vlog 15-60s 9:16；时长参考 15-60s, 3-5s shots；单镜不超过所选模型上限，超了先拆拍。

## Hong Kong Folk Horror Comedy / Hong Kong Folk Horror Comedy

触发 / Triggers: 港式恐怖喜剧、僵尸片、林正英、80年代港片、民俗恐怖、港产片、鬼片喜剧、茅山道士、Hong Kong horror comedy、jiangshi、Mr. Vampire、80s HK cinema、folk horror、candlelight moonlight、retro film grain、Taoist priest

- Four-quadrant scene sheets with cold-warm light contrast (red candle orange vs pale green moonlight fog), low saturation, retro grain; comic-horror SFX tone
- 原流程阶段：spec (80s-90s HK, dark tone warm undertones) → storyboard (strictly follow user plot) → elements with four-quadrant lighting scene sheets → voices → shots → folk music + comedic/horror SFX → super resolution → ass…
- 成片形态：HK horror comedy ~80-90s；时长参考 80-90s total (4-15s shots)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：asset-aspect-isolation、lip-sync/dialogue-attribution、model-lock、shot-continuity、three-view+4grid-scene、user-plot-fidelity。

## Humanistic Documentary Film / Humanistic Documentary Film

触发 / Triggers: 人文纪录片、纪实、人物纪录片、生活纪录、自然光、长镜头纪实、旁白纪录片、humanistic documentary、observational、natural light、2.35:1 anamorphic、narration、slice of life documentary

- Natural light only (morning/dusk/overcast/window), 16:9 or 2.35:1, restrained handheld
- 原流程阶段：spec → storyboard → asset binding → element images → start frames → shots → narration + BGM → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：documentary 5-12s shots；时长参考 6-12s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame。

## Humanized Cat Shorts / Humanized Cat Shorts

触发 / Triggers: 猫咪拟人、猫咪短剧、集体情绪、猫版回忆、萌宠情感、怀旧猫、治愈猫咪、humanized cat、cat nostalgia、pet emotional short、cat-ification、logline、feline instincts

- Prompt as coherent natural language: Subject + Action + Scene + Lighting/Tone + Composition (no tag lists); action order camera -> subject -> environment -> sound; keep feline instincts
- 原流程阶段：mood+context selection and logline → scene breakdown with cat-ification translation → storyboard → elements → shots → BGM → assembly (7 steps)；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：cat short 10-20s 9:16；时长参考 10-20s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：3s-hook/7s-climax、ip-likeness-avoidance、natural-language-prompt-formula、no-music+no-subtitles、no-subtitles、shot-continuity。

## Immersive Interior Design Tour / Immersive Interior Design Tour

触发 / Triggers: 室内设计、家居漫游、装修、空间漫游、侘寂、样板间、家装视频、房屋展示、interior design tour、room walkthrough、wabi-sabi、Nordic minimalism、light luxury、home tour、panoramic interior

- Style keywords as compact tags (Wabi-sabi · diffused light · low-saturation warm); 4-6 frames emotional arc; camera-movement annotation rule; 0-2s hook
- 原流程阶段：requirements (space type, style keywords) → multimodal reference analysis → 4-6 frame storyboard with emotional arc → wide panoramic interior images → video → BGM → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：interior tour 15s 9:16；时长参考 15s fixed；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Industrial Product Commercial Video / Industrial Product Commercial Video

触发 / Triggers: 工业产品广告、产品宣传片、科技产品、机械、产品展示、冷工业风、苹果风、发布会视频、industrial product ad、product commercial、hard key light、Apple-style、tech product、cold industrial、product launch video

- Style presets: A Cold Industrial (black studio, single hard key, rim edge, steel + tech blue), C Minimalist White (soft light, Apple clean); duration tiers with recommended ratios
- 原流程阶段：decision parameters (duration, ratio, style) → spec → asset analysis → element images → super resolution → storyboard → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：product commercial 15-180s；时长参考 15/30/60/120/180s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：3s-hook/7s-climax、anchor-frame、no-music+no-subtitles、no-subtitles、shot-continuity。

## J-Pop Idol MV / J-Pop Idol MV

触发 / Triggers: 偶像MV、日系偶像、平成、青春MV、女团、J-Pop、夏日青春、学园、J-Pop idol、idol MV、Heisei、youth film、girl group、after school、summer youth、center girl

- Five member archetypes (center, genki, shy, cool, emotional), scene templates, Heisei highlight bloom/flare retained; vertical needs Wan2.6/Kling since Seedance lacks native vertical
- 原流程阶段：spec (Heisei film idol, summery youth color) → storyboard (daily life -> after school -> friendship -> practice -> stage -> sunset) → member archetype key elements → scene templates → voices → vertical (9:16) mode…
- 成片形态：idol MV 30s-3min；时长参考 5-30s shots; 9:16 vertical rules；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：natural-language-prompt-formula、no-music+no-subtitles、no-subtitles、shot-continuity、three-view+4grid-scene。

## Japanese Anime-Style Manga Dramas / Japanese Anime-Style Manga Dramas

触发 / Triggers: 日漫风、漫剧、日系动画、漫改短剧、分镜动画、多机位、动画短片、Japanese anime、manga drama、multi-camera narrative、physical lighting、restrained performance、2K identity sheet、anime short

- Principles: multi-camera narrative, physical lighting, restrained performance, continuity; asset tagging by role (start_frame/end_frame/reference_*); same-model image variation
- 原流程阶段：parse inspiration/script (mark auto-expanded) → spec → asset tagging (start/end frame, ref image/video/audio) → storyboard → identity sheets 16:9 2K → shots → voices → super resolution → assembly；每个阶段停下让导演确认，已有素材先…
- 成片形态：anime short 10s-10min；时长参考 7-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、lip-sync/dialogue-attribution、no-music+no-subtitles、no-subtitles、shot-continuity。

## Ling Cage-Style Apocalyptic Sci-Fi Short / Ling Cage-Style Apocalyptic Sci-Fi Short

触发 / Triggers: 凌之笼、末日科幻、后末日、怪物、生态、半写实3D、CG科幻、废土、post-apocalyptic、creature、semi-realistic 3D CG、Cthulhu、horror sci-fi、mana ecology、apocalypse short

- Semi-realistic 3D CG look (not cel); horror: claustrophobic low-light jump scares, sound emphasis on roars/slime; 7 micro-shake and 16 climax mentions; same-model retry once, no silent downgrade
- 原流程阶段：spec (24fps) → storyboard → verify all elements bound → element assets GPT Image 2 → video Seedance 2.0 (single retry rule) → audio → super resolution → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：apocalyptic sci-fi 1-3 min；时长参考 4-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：3s-hook/7s-climax、anchor-frame、asset-aspect-isolation、chiaroscuro/negative-fill、handheld-micro-shake+film-grain、model-lock、no-music+no-subtitles、no-subtitles、shot-continuity、three-view+4grid-scene。

## M Countdown Stage Workshop / M Countdown Stage Workshop

触发 / Triggers: 音乐舞台、能力对决、舞台秀、双人对决、特效对战、M Countdown、户外舞台、技能展示、stage show、ability duel、two-character battle、audience POV、live performance、skill lighting、theme park stage

- Audience-POV phone-lens look, dual-character conflict default; avoid copyrighted-IP look by weakening traits and strengthening skill-light descriptions
- 原流程阶段：info collection and spec → storyboard (pause) → key element assets (pause) → shot video (pause) → VO+BGM (pause) → timeline assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：15s stage-battle clip (single shot)；时长参考 15s (up to 105s)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：handheld-micro-shake+film-grain、ip-likeness-avoidance、no-music+no-subtitles、no-subtitles。

## Methodology Video Builder / Methodology Video Builder

触发 / Triggers: 方法论视频、培训视频、SOP、知识讲解、专家讲解、PPT风格、企业培训、课程、methodology video、training、SOP、explainer、PPT-style、expert avatar、slide layout、instructor voice

- PPT-layout screen composition: layout ratio + core logic diagram / expert avatar + background; 3:4 or 1:1 cards with 15% safe padding; warning lines use serious instructor tone
- 原流程阶段：spec (tech minimalist blue) → document analysis -> logic chain → storyboard → card design → video → voiceover → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：training/explainer video；时长参考 3-15s clips；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、no-music+no-subtitles、no-subtitles、sample-then-full、shot-continuity。

## One-Take Commercial / One-Take Commercial

触发 / Triggers: 一镜到底广告、长镜头广告、连续镜头、产品广告、无缝转场广告、一镜到底、one-take commercial、continuous shot ad、seamless continuation、chained shots、product flythrough

- From shot 2 onward, each prompt starts with a continuation description: character position, gaze, gesture, lighting, shot size/angle inherited from previous end
- 原流程阶段：spec → storyboard → asset binding → elements → start frame per chunk → final_shot with continuation description → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：one-take ad 30-45s (15s chunks)；时长参考 10-15s chunks, up to 3 min；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：sample-then-full、shot-continuity。

## One-Take Film Short / One-Take Film Short

触发 / Triggers: 一镜到底短片、长镜头短片、单镜头叙事、13种风格、一镜到底电影、one-take film、single shot narrative、continuous long take、13 styles、claymation、steampunk、space grid

- Choice of 13 styles (realism, anime, cyberpunk, wasteland, steampunk, ink, gothic, surreal, ghibli, clay, bauhaus, 70s, baroque); multi-angle grid scene sheet for spatial consistency
- 原流程阶段：spec + choose from 13 styles → asset analysis (grid image space analysis) → storyboard confirm (trajectory) → elements + voices → start frames chained → shots → music → super resolution → assembly；每个阶段停下让导演确认，已有素材…
- 成片形态：one-take narrative ~70s；时长参考 70s (15s segments)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：15s-table-head-to-tail、chiaroscuro/negative-fill、ip-likeness-avoidance、lip-sync/dialogue-attribution、no-music+no-subtitles、no-subtitles、sample-then-full、shot-continuity、three-view+4grid-scene。

## Panel talk show / Panel talk show

触发 / Triggers: 圆桌、脱口秀、访谈、对谈、多人对话、播客视频、辩论、谈话节目、panel talk show、roundtable、interview、debate、podcast video、multi-speaker、dialogue scene

- Same official skeleton with audio before video; framing + chiaroscuro lighting; speaker template: camera + emotion + speaking state + physical action
- 原流程阶段：spec → storyboard → element images → audio (narration/BGM) → keyframe per shot → shot video (keyframe + audio refs) → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：talk show up to 3 min；时长参考 3 min；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、lip-sync/dialogue-attribution、no-subtitles、video-prompt-dimensions。

## Pet & Kid POV Comedy / Pet & Kid POV Comedy

触发 / Triggers: 宠物和小孩、萌宠喜剧、宝宝宠物、POV喜剧、闯祸、家庭搞笑、宠物龙、双主角喜剧、pet and kid、POV comedy、trouble evidence、dual-subject performance、family comedy、pet dragon、chain 15s segments

- Extract last stable frame of previous 15s as reference; dual-subject performance density; trouble evidence must be visible; handheld POV
- 原流程阶段：spec lock (pet + child, size ratio) → character identity lock → POV storyboard → key element scenes/props → video segments with last-frame inheritance → cover image → timeline synthesis；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：comedy 15/30/45s (15s segments)；时长参考 15-45s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Pet 9-to-5 Vlog / Pet 9-to-5 Vlog

触发 / Triggers: 宠物上班、宠物vlog、宠物拟人、手持vlog、四季光线、宠物日常、猫狗vlog、上班族宠物、pet vlog、pet 9 to 5、anthropomorphic pet、handheld vlog、seasonal lighting、weather variants、commute

- Weather/season lighting overlays without rebuilding scene (e.g., winter morning ~6000K cool window vs warm indoor, visible breath); 18 handheld mentions
- 原流程阶段：character analysis + anthropomorphic image confirmation → spec → storyboard (scene elements w/ lighting presets) → media generation → video (final_shot) → narration → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：pet handheld vlog 9:16；时长参考 2-5s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Premium 3D Period Short Drama / Premium 3D Period Short Drama

触发 / Triggers: 3D古装、国风3D短剧、古装短剧、3D动画短剧、精品短剧、古代、3D国漫、3D period drama、3D Chinese animation、costume drama、premium short drama、QC checklist、dialogue camera movement

- QC checklist: lens-relative spatial writing, every dialogue cut contains a camera movement term, no zero-movement talking shots; strict script consistency
- 原流程阶段：scenario detection (0-1 / semi-finished) → script/asset analysis → spec (16:9 fixed) → character/scene design sheets → voices → segment videos → QC checklist → super resolution → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：3D period short drama episodes；时长参考 1-15s cuts, 15s segments；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、lip-sync/dialogue-attribution、no-music+no-subtitles、no-subtitles、shot-continuity、three-view+4grid-scene。

## Product Visual TVC Advertising Promotion / Product Visual TVC Advertising Promotion

触发 / Triggers: TVC、品牌广告、代言人广告、品牌调性、广告片、品牌大片、15秒广告表、广告创意、TVC、brand commercial、spokesperson ad、brand tone、15s storyboard table、luxury feel、product ad direction

- 15s table with 3s hook / 7s climax; each table must connect to prior table (shot, camera, music state, SFX tail, energy); brand tone sources (luxury, fashion, sport, auto, 3C)
- 原流程阶段：prerequisites (spokesperson + scene tone ref mandatory) → visual DNA analysis → brand tone analysis → TVC creative direction → pre-production script → global storyboard table → storyboard registration → prompt eng…
- 成片形态：TVC 15s tables (multiple)；时长参考 15s segments；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：15s-table-head-to-tail、3s-hook/7s-climax、ip-likeness-avoidance、model-lock、no-subtitles、user-plot-fidelity。

## Retro Kung Fu Comedy / Retro Kung Fu Comedy

触发 / Triggers: 功夫喜剧、港式功夫、80年代、宠物拟人、周星驰风格、复古功夫、搞笑武打、kung fu comedy、80s Hong Kong、retro martial arts、anthropomorphic pet、Stephen Chow、side backlight、film grain

- Hard light outlines silhouettes, side-backlight, low saturation + strong lighting; uneven film grain denser in shadows, no skin smoothing; no subtitles/BGM by default
- 原流程阶段：creative brief (spec) → reference analysis → storyboard → key elements → shot videos → BGM (optional) → super resolution → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：comic kung-fu clip 15-80s；时长参考 1-2s fast cuts, 15s default；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Romantic Tension Short / Romantic Tension Short

触发 / Triggers: 暧昧、拉扯、情感张力、暧昧短片、恋爱氛围、心动、暗恋、情侣、眼神拉扯、romantic tension、ambiguity、intimate atmosphere、slow burn、eye contact、near-kiss、love short、live-action romance

- Two modes (narrative vs ambiguous atmosphere), action library, tension beat structure (setup -> ambiguity escalation -> climax/aftermath), no hard-cut to climax; 45 prohibitions; live-action only
- 原流程阶段：aspect + relationship type cards → mode A (full episode) vs B (atmosphere clip) → spec → key elements (styling, action library) → shots → super resolution → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：romance short 60-90s or 1-5 shot atmosphere clip；时长参考 60-90s / 20s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、natural-language-prompt-formula、shot-continuity、user-plot-fidelity。

## Sci-Fi Live-Action Films / Sci-Fi Live-Action Films

触发 / Triggers: 科幻实拍、硬科幻电影、写实科幻、外星生态、太空、非赛博朋克、科幻片、live-action sci-fi、hyper-realistic sci-fi、alien ecology、non-cyberpunk、physical materials、source lighting、space film

- Default 'Hyper-Realistic Sci-Fi Film': physical materials, source-based lighting; explicitly not cyberpunk (no neon, holograms, rain streets, implants as default); bioluminescence only as local light
- 原流程阶段：creative structuring + style lock → asset prompting (scene refs) → storyboard and video production → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：hyper-real sci-fi 60-90s；时长参考 3-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：asset-aspect-isolation、chiaroscuro/negative-fill、lip-sync/dialogue-attribution、no-music+no-subtitles、no-subtitles、shot-continuity、three-view+4grid-scene。

## Stickman-Style Educational/Narrative Short Videos / Stickman-Style Educational/Narrative Short Videos

触发 / Triggers: 火柴人、科普视频、知识讲解、简笔画、教育短片、手绘极简、解说视频、火柴人动画、stickman、stick figure、educational video、explainer、minimalist hand-drawn、science explainer、whiteboard style

- Four presets (Classic Science, Warm Narrative, Calm Analysis, Tense Suspense) with accent/background colors; full style-lock keyword segment in every prompt; no realistic lighting/shadows; camera = direction + speed + s…
- 原流程阶段：spec (theme, duration, preset, protagonist) → requirements clarification → planning node → visual node → generation node → audio node → assembly node；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：explainer 1/3/5 min；时长参考 1-5 min (8-30 shots)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Taiwanese Accent Short Drama Studio_v2 / Taiwanese Accent Short Drama Studio_v2

触发 / Triggers: 台湾腔、台剧、方言短剧、台湾口音、日常短剧、街头生活、口型同步、配音、Taiwanese accent、Taiwan drama、dialect short drama、lip-sync、handheld realism、crowd behavior、dubbing

- Dialogue every 3-5 seconds, handheld breathing, background crowds with at least 3 behaviors per scene, sample-then-full with auto-retry once on camera rule failure
- 原流程阶段：input analysis and story lock (dialogue every 3-5s) → character design → scene design (crowd >=3 behaviors) → shot list → sample generation (1-2 key emotional shots) → full generation and QC (lip-sync error <=0.05…
- 成片形态：dialect short drama；时长参考 3-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：lip-sync/dialogue-attribution、no-subtitles、sample-then-full、shot-continuity。

## Toy IP Design Kit / Toy IP Design Kit

触发 / Triggers: 潮玩、IP设计、盲盒、周边、联名、IP形象、文创周边、手办、toy IP、designer toy、merchandise、blind box、IP character design、product mockups、brand mascot

- Fixed immutable brand name and palette across all steps; facial-contour benchmark for consistency; music BPM/instrument spec
- 原流程阶段：IP design brief (fixed brand + palette) → reference analysis (facial contour) → character images → merch product images (tote, case, pillow...) → storyboard → music (fashion electronic 120-128 BPM) → video → assem…
- 成片形态：IP character stills + merch mockups + 30s video；时长参考 30s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：3s-hook/7s-climax、ip-likeness-avoidance、model-lock。

## Traditional Craft Documentary / Traditional Craft Documentary

触发 / Triggers: 传统工艺、非遗、匠人纪录片、陶瓷、手工艺纪录片、窑、古籍、三幕纪录、traditional craft、intangible heritage、artisan documentary、kiln、process nodes、three-act documentary、macro documentary

- Six-grid (2x3) per 15s with 18 nodes; woodblock texture x ultra-realistic macro x documentary; shot examples (artisan appearance, kiln inspection handheld side light)
- 原流程阶段：craft spec (Craft_Spec.md) → craft literature analysis → three-act script + narration → 2x3 six-grid director's shot list (18 nodes) → video via grid matrix → BGM + VO layers → final edit + upscaling；每个阶段停下让导演确认，已…
- 成片形态：craft documentary 45s (3 x 15s)；时长参考 45s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Travel Vlog Master V2.0｜Cinematic Travel Vlog Generation Skill / Travel Vlog Master V2.0｜Cinematic Travel Vlog Generation Skill

触发 / Triggers: 旅行vlog、旅游、旅拍、电影感旅行、景点、大理、冰岛、旅行短片、旅行、旅行 vlog、旅途、travel vlog、cinematic travel、real location、voiceover copy、6:3:1 color、three-view character、landmark、travel、trip vlog

- Lighting and color deconstruction with 6:3:1 ratio; voiceover type (lyrical/story/reflective); verify real-world landmark references
- 原流程阶段：input analysis → mandatory params (duration, ratio, voiceover) → character three-view redraw → voiceover copy type identification → real scene reference confirmation → storyboard → video → voice/BGM → assembly；每个阶…
- 成片形态：cinematic travel vlog 15s+；时长参考 15s+；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6:3:1-color、asset-aspect-isolation、no-subtitles。

## Unboxing & First-Impressions Product Ads / Unboxing & First-Impressions Product Ads

触发 / Triggers: 开箱、测评、种草、博主、数码、美妆测评、第一印象、真实感广告、unboxing、first impressions、product review、influencer style、UGC ad、3C digital、beauty review

- Aim for authenticity over advertising feel: real influencer filming, no over-lighting or perfect composition; category-specific focus (3C: unboxing ritual + function test + spec viz; beauty: application + before/after +…
- 原流程阶段：decision params (category, ratio, duration) → spec → storyboard → generation (handheld) → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：review/unboxing ads 18s+；时长参考 18s+；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、no-music+no-subtitles、no-subtitles、shot-continuity。

## Urban Memory Narrative Short / Urban Memory Narrative Short

触发 / Triggers: 城市记忆、都市叙事、人物故事、生活短片、故事前提、时代记忆、情感叙事、urban memory、city narrative、story premise、social information carriers、narrative short、emotional dilemma

- Scene elements carry social information (geography, era, light, signifiers); 16:9 or 4:3/2.35:1 to emphasize oppression/intimacy; low saturation not mandatory
- 原流程阶段：story premise (parse or card-guided) → spec → storyboard → character/scene elements → start frame by shot type → narration/BGM → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：narrative short 1-3 min；时长参考 1-3 min (14-15s shots)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、sample-then-full。

## Your Girlfriend is Online (POV) / Your Girlfriend is Online (POV)

触发 / Triggers: 女友视角、女朋友、第一视角恋爱、沉浸式陪伴、POV女友、虚拟女友、陪伴、girlfriend POV、immersive companion、eye contact、virtual girlfriend、romantic POV、cute animal POV、IP character

- Subject-type branching; emotional state + eye-contact relationship with lens (direct/looking back/downcast) as anchor; light direction + color temperature extraction (golden-hour side backlight etc.)
- 原流程阶段：pre-check (image or scene text) → subject type determination (female portrait / small animal / IP character) → spec → emotional tone anchoring → elements → storyboard → shots → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：15-60s POV companion clips；时长参考 15-60s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：15s-table-head-to-tail、ip-likeness-avoidance。

## 「Peripheral Vision 12-Shot」 Jewelry Ad Vlog / 「Peripheral Vision 12-Shot」 Jewelry Ad Vlog

触发 / Triggers: 珠宝广告、首饰、余光、12镜头、小红书、种草vlog、项链、戒指、jewelry ad、peripheral vision、12-shot、xiaohongshu vlog、necklace、ring、lifestyle ad

- 12-shot structure that frames jewelry in peripheral vision; environment color temperature/lighting extraction for tone; inputs tagged by category
- 原流程阶段：aspect ratio ask → input categories (Character/Jewelry/Environment) → spec → storyboard (12 shots) → media generation (Kling/Nano Banana) → music → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：12-shot jewelry vlog；时长参考 3-8s shots (~60s)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：handheld-micro-shake+film-grain、ip-likeness-avoidance、no-music+no-subtitles、no-subtitles、sample-then-full、shot-continuity。
