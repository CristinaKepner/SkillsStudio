# 视觉风格 / Visual style

色盘、光、镜头、材质；决定 project.style 与节点 prompt 里的风格锚点

## 宫崎骏式手绘动画 / Miyazaki-inspired animation

触发 / Triggers: 宫崎骏、吉卜力、手绘动画、龙猫、千与千寻、赛璐璐、二维动画、手绘水彩、水彩绘本、绘本动画、绘本风、水彩动画、miyazaki、ghibli、hand-drawn animation、cel animation、2d anime、watercolor animation、storybook animation、picture book

- 拒绝静态 PPT 与廉价动画：角色、动物、自然元素、机械都要有真实的运动逻辑，儿童角色要有生活化细节。
- 默认高质量 2D 手绘：柔和轮廓、水彩背景、分层赛璐璐、手绘光影、纸纹、逐帧感；严禁廉价 3D 塑料感、过度平滑 CGI、卡通贴纸感。
- 整个世界都要呼吸：风吹草叶、云慢移、溪流反光、树影斑驳、锅炉蒸汽、齿轮、螺旋桨、衣褶、动物耳尾都要有细微一致的运动。
- 画面三层：前景快、中景角色自然、远景山云慢、背景水彩纹理稳定；拒绝扁平贴纸感。
- 长剧本拆成 15 秒一段，每段 3–5 个高频切镜；角色与场景用设定图做多模态参考绑定，不做多格分镜。
- 提示词全部用中文（工具名/模型名除外）。

## 8-bit 复古街机 / 8-bit retro arcade

触发 / Triggers: 8位、8-bit、像素、像素风、复古游戏、街机、红白机、8-bit、pixel art、retro arcade、nes、chiptune

- 先判断要做什么：单张图、角色 sprite、场景/关卡、首帧、5 秒图生视频还是 15 秒完整短片；流程按需求理解→主题定位→像素风格→角色/敌人/道具/关卡/UI 设计→资产规划→图像提示词→分镜→视频提示词→剪辑与音效建议。
- 限定色板与像素网格全片一致；镜头用游戏机位（横版卷轴、俯视、固定屏）；动作按关键帧节拍跳变，不做平滑插值。
- HP 条、分数、关卡标题等 UI 元素是画面语言的一部分；禁止写实光照和景深。

## Lemo-Opuscar 代码短片（59 种风格） / Lemo-Opuscar code film

触发 / Triggers: 油画厚涂、水彩笔刷、水墨、浮世绘、白板讲解、代码短片、风格库、impasto、watercolor brush、ink wash、ukiyo-e、whiteboard explainer、code film、which styles

- 先写 Treatment：一句主张、三套结构候选、逐镜理由、beat sheet、声音 cue map；再进生产。
- 前 3 秒要有钩子；全片至少两处真正的静默；声音 cue 与画面 beat 对齐。
- 风格从库里按名字选（油画厚涂、水彩笔刷、中国水墨、浮世绘、白板讲解…），一片一种风格一套色板。
- 每镜写「为什么这一镜」；参考教机制，不抄具体镜头。

## 视觉风格规范（calesthio visual-style-direction） / Visual style direction

触发 / Triggers: 风格规范、视觉语法、美术指导、品牌风格、参考图但不要抄、风格不统一、色板、lookbook、style guide、visual grammar、art direction、brand look、palette、assets look unrelated、style bible

- 先约束后参考：参考账本分三栏 —— 观察到的证据 / 可迁移的机制 / 必须排除的身份性细节；参考教机制，不抄镜头或角色。
- 出 2–4 条真正不同的路线（至少改 3 个结构维度），不是换色；再定一句论点（沟通意图+视觉张力+行为规则）。
- 风格写成不变量 / 受控变量 / 例外 / 反模式；光的规则格式：主光大小/方向/高度/硬度/颜色、补光比、负补光、实用光源。
- 焦段按观者与主体的关系和距离定，不只写 mm；运动分 reveal / orient / emphasize / transition 四类，各有目的与时长。
- 每条风格规则配一张验证帧；五道审查门：忠于简报、原创与权利、系统一致、生产韧性、可及性与连续性；修复顺序：沟通>权利>连续性>层级>光色材>机位运动>打磨。

## 画术艺术动画（36 风格） / huashu-art-motion

触发 / Triggers: 梵高、莫奈、古埃及、包豪斯、艺术动画、画术、名画风格、艺术史、van gogh、monet、bauhaus、ancient egypt、art history animation、painterly

- 每种艺术风格有参数化片段：笔触、色板、运动规则；选风格先选参数不选形容词。
- 镜头是标点：运镜只在需要断句处用，点名六种做坏的方式（无目的漂移、连续推拉、每镜都动…）。
- 九类解说语法 + 八类参数化片段；交付前过 QA 门禁；复杂人物需自备角色资产或生成帧。

## 90s Magical Girl Anime / 90s Magical Girl Anime

触发 / Triggers: 90年代魔法少女、美少女战士、变身、魔法少女、赛璐璐、日式动画、变身战斗、OP风格、少女动漫、magical girl、90s anime、transformation sequence、sailor moon style、cel animation、henshin、anime battle、shoujo

- Transformation-sequence beat structure, cel-anime look, per-character voice lock, 5s/3s shot pacing with climax peaks, long negative lists
- 原流程阶段：global design and spec (ref upload) → key elements (characters/props/scenes) → key_element_audio voices → storyboard → transformation shot design → shot videos → music/OP → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：anime short/MV ~90s；时长参考 90s (15s segments)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：3s-hook/7s-climax、anchor-frame、lip-sync/dialogue-attribution、no-subtitles、shot-continuity。

## Bullet Time Short Film / Bullet Time Short Film

触发 / Triggers: 子弹时间、时间冻结、环绕镜头、黑客帝国、慢动作、时间静止、360环绕、bullet time、time freeze、matrix effect、orbit shot、slow motion、360 rotation、frozen moment

- Bullet-time shot design with multi-angle scene grids (4-up reference) and character three-views; model lock
- 原流程阶段：director guidance (2-3 story directions) → script → shot list → spec (GPT Image 2 + Seedance 2.0 locked) → three-view + 4-grid scene refs → video → super resolution → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：bullet-time short 15-60s；时长参考 4-15s per shot；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、asset-aspect-isolation、model-lock、natural-language-prompt-formula、no-music+no-subtitles、no-subtitles、sample-then-full、shot-continuity、three-view+4grid-scene。

## Classic 3D J-Horror Folklore Style / Classic 3D J-Horror Folklore Style

触发 / Triggers: 日式恐怖、J-Horror、民俗恐怖、恐怖游戏、鬼片、惊悚、3D恐怖、诅咒、J-horror、folk horror、horror game、ghost、chiaroscuro、desaturated、3D horror、creepy

- Desaturated palette (lead gray, cyan-gray, grayish-green, aged wood), chiaroscuro; 1-2s jump beats; 31 prohibitions
- 原流程阶段：spec and character/monster pre-selection → reference analysis (lighting/color) → checkpoint 1/2 storyboard review → elements → video → music → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：horror short / game-style cinematic；时长参考 5-10s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：chiaroscuro/negative-fill、shot-continuity。

## Dark Chinese Mythic Fantasy (Black Myth: Wukong Style) / Dark Chinese Mythic Fantasy (Black Myth: Wukong Style)

触发 / Triggers: 黑神话、悟空、暗黑国风、东方奇幻、神话、废墟美学、国风游戏CG、妖怪、Black Myth Wukong、dark Chinese fantasy、oriental ruin、mythic、game cinematic、volumetric light、Tyndall effect、demon

- Low-saturation dark gray/dark red/dark gold palette, volumetric light, reuse previous shot video as reference_video for action continuity
- 原流程阶段：spec (ambient acoustic profile) → reference analysis → storyboard → key elements + voices → shot videos with previous-shot reference_video continuity → SFX/music → super resolution → assembly；每个阶段停下让导演确认，已有素材先绑定不重…
- 成片形态：dark fantasy game-cinematic short；时长参考 4-6s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：chiaroscuro/negative-fill、ip-likeness-avoidance、lip-sync/dialogue-attribution、no-subtitles、shot-continuity、three-view+4grid-scene、user-plot-fidelity。

## Hermès Scarf Illustration Style / Hermès Scarf Illustration Style

触发 / Triggers: 爱马仕丝巾、丝巾插画、奢侈品插画、印花风格、装饰画、高级感插画、Hermes scarf、silk print、luxury illustration、gouache、ornamental border、gem tones

- Ivory/sand base with gem-tone accents (ochre gold, vermilion, royal/Prussian blue, emerald), soft even light, no specular; wide + close-up shot pair; 3s per shot
- 原流程阶段：theme confirm + spec → shot list with wide+close-up pair per scene → element images → paired video generation → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：illustrated vignette ~3s x N；时长参考 3-5s per shot；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Ink-Wash Martial Arts Video / Ink-Wash Martial Arts Video

触发 / Triggers: 水墨武侠、水墨风、国风武侠、书法定格、五行、仙侠水墨、墨色、江湖、ink wash、wuxia、calligraphy freeze-frame、five elements、Chinese ink、martial arts、xuan paper、sujiaomo

- Element-specific burst palettes with explicit area ratios (fire vermilion vs charcoal; water 60% indigo; wood 65% stone green), calligraphy freeze-frame cards, physical lighting for ultimates
- 原流程阶段：spec (ink wash, 720p) → storyboard incl. calligraphy freeze-frame cards → reference analysis (character, action video) → elements + voices → shots → SFX/music → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：ink-wash wuxia short；时长参考 1-5s shots, long form；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：lip-sync/dialogue-attribution、no-subtitles、shot-continuity、three-view+4grid-scene。

## LEGO Minifigure Shorts / LEGO Minifigure Shorts

触发 / Triggers: 乐高、LEGO、积木人、定格动画、玩具动画、积木短片、乐高人仔、LEGO、minifigure、brick animation、stop motion、toy short、ABS plastic、turnaround sheet

- Character turnaround prompt formula: official LEGO style, ABS plastic, studio lighting, front/side/back + expression sheet; camera should serve narrative, avoid flashy moves
- 原流程阶段：analysis summary + confirm → script (logline, three-act) → spec → storyboard → assets (turnaround sheets) → shots → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：LEGO short 8-15s；时长参考 8-15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Millennial Chinese Dreamcore / Millennial Chinese Dreamcore

触发 / Triggers: 千禧梦核、梦核、2000年代、童年记忆、怀旧、中国式梦核、儿时、老房子、dreamcore、millennial nostalgia、liminal space、childhood video、Y2K Chinese、cyan-green tone、overexposure、VHS look

- Cyan-green, burnt-yellow, fluorescent cold tones with slight overexposure and grain; scene pool; no narration
- 原流程阶段：aspect + POV cards → script (AI default: ~2000 Chinese childhood) → dream-core scene pool → spec → storyboard → generation → music → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：dreamcore short 10-15s shots；时长参考 10-15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：natural-language-prompt-formula。

## Million-View Viral Wool Felt Animation Skill / Million-View Viral Wool Felt Animation Skill

触发 / Triggers: 羊毛毡、毛毡动画、手工质感、治愈动画、爆款、毛毡风、可爱动画、竖屏动画、wool felt、needle felting、handmade texture、stop motion look、viral animation、cute felt、9:16 felt

- Core style anchor terms required in every prompt; element image prompt + video prompt templates; time-segmented description per 10-15s shot (0-4s / 4-10s / 10-14s)
- 原流程阶段：receive copy → spec (9:16 fixed, built-in felt baseline) → storyboard → character/scene elements → shot video (time-segmented) → BGM → composite/export；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：felt animation 10-15s per shot, 9:16；时长参考 10-15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-subtitles。

## Miniature World Creative Short Film / Miniature World Creative Short Film

触发 / Triggers: 微缩世界、移轴、迷你模型、小人国、节日祝福、微缩摄影、治愈短片、模型场景、miniature world、tilt-shift、diorama、model scene、holiday greeting video、miniature photography、gentle story

- Tilt-shift miniature model photography, warm gentle tones, restrained camera; character-arc small stories; checkpoint at each stage
- 原流程阶段：spec confirmation (ratio, resolution, duration) → story script planning → key elements → shot videos → rough cut preview → final output；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：miniature story 60-90s；时长参考 60/90s, 10-18 shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、asset-aspect-isolation、lip-sync/dialogue-attribution、no-music+no-subtitles、no-subtitles。

## Soft & Cute 3D Healing Animation / Soft & Cute 3D Healing Animation

触发 / Triggers: 治愈3D动画、软萌、可爱3D、3D治愈、皮克斯风、圆润角色、治愈系、60秒动画、soft cute 3D、healing animation、Pixar-like original、rounded characters、60 sec healing short、gentle interaction

- Soft diffused ~45 degree front-side key with weak opposite fill, no overhead/backlit hard edges/cold light; describe head-to-body ratio, material, edge bevel instead of IP names; 4-part healing arc; confirm shots 1-3 be…
- 原流程阶段：reference analysis (8 dimensions) → 3 creative directions → image asset types → storyboard 4 parts (warm opening, minor incident, gentle interaction, healing end) → shots 1-3 sample then confirm → audio；每个阶段停下让导演确…
- 成片形态：60s healing animation, 5s shots；时长参考 60s (5s shots)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、model-lock、sample-then-full、shot-continuity。

## Stardew Valley Pixel Art Nostalgic Short / Stardew Valley Pixel Art Nostalgic Short

触发 / Triggers: 星露谷、像素风、16-bit、田园、怀旧像素、回忆短片、像素回忆、照片转像素、Stardew Valley、16-bit pixel art、pastoral、nostalgia、memory photos to pixel、emotional arc、farm

- Shot durations by emotional phase (emotional climax 8-10s slow move), per-scene color/lighting scheme embedded in element scenes; ImageToImage to blend photos into pixel style
- 原流程阶段：spec (16-bit, warm pastoral) → memory photo analysis → storyboard (Intro/Daily/Build-up/Conclusion) → pixel character/scene sheets → start frames → video → music/song → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：pixel memory short 30-90s；时长参考 30-90s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-subtitles、shot-continuity。

## Surreal Pop Aesthetic Concept Video Generation / Surreal Pop Aesthetic Concept Video Generation

触发 / Triggers: 超现实波普、巨物、巨大物体、色块、极简色块、概念视频、波普艺术、荒诞摄影、surreal pop、giant object、color block、minimalist set、conceptual photography、absurd mundane action、pop art video

- Core formula: real person + giant everyday object/creature/plant + serious mundane action + minimalist color block; floor color contrasting background; negative list against ecommerce-white-studio; do not copy reference…
- 原流程阶段：style deconstruction (mode A with ref / mode B without) → creative design formula → image prompts → video prompts → negatives；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：concept stills + short clips 5s；时长参考 5s；单镜不超过所选模型上限，超了先拆拍。

## Takarazuka Revue Stage Performance Aesthetics / Takarazuka Revue Stage Performance Aesthetics

触发 / Triggers: 宝冢、宝塚、歌剧、华丽舞台、男役、日本歌舞团、舞台美学、闪耀、Takarazuka、revue、stage performance、otokoyaku、grand staircase、musical theatre Japan、2.39:1 stage

- 3D matrix (6 troupes x 6 emotional styles x 4 stage formats) locks palette/costume/makeup/cinematography/music; Takarazuka-specific shot codes
- 原流程阶段：3D matrix (troupe x emotion x stage format) → spec (2.39:1, Japanese) → storyboard with Takarazuka lens codes → elements → voices → video → songs → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：stage revue 12-15s shots；时长参考 10-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、no-music+no-subtitles、no-subtitles、shot-continuity。

## Ukiyo-e Aesthetic Short Film / Ukiyo-e Aesthetic Short Film

触发 / Triggers: 浮世绘、日本版画、江户、富士山、武士妖怪、和风、葛饰北斋、木版画、ukiyo-e、woodblock print、Hokusai、Edo、Mount Fuji、yokai、samurai、Japanese art school

- Art-school consult (palette), camera-move code library U-00 to U-09 with English keywords, 9:16 recreates original portrait print proportions; tranquil pace default
- 原流程阶段：collect info (assets, art school, pacing) → emotional arc (three-act) → spec (pause) → art school and color palette consultation (loop) → storyboard with camera codes U-00..U-09 → video (confirm) → VO, SFX, BGM → …
- 成片形态：ukiyo-e short 15s-3 min；时长参考 15s/30s/1min/3min；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、camera-code-library、no-subtitles。
