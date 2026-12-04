# 流程骨架 / Workflow

阶段顺序、确认点、一致性锁；决定节点图的形状

## 故事驱动短片流程 / Story-driven video pipeline

触发 / Triggers: 故事、剧情、短片、叙事、微电影、讲一个、分镜、剧本、story、narrative、short film、plot、storyboard、screenplay、micro film

- 先定全片规格（标题、类型、画幅、时长、视觉风格、语言），再出分镜，再元素图→关键帧→镜头视频→音轨→合成；每个阶段停下让导演确认，不一口气跑完。
- 关键元素先定义：主体、场景、道具各出一张元素图；角色有多种状态就分别写明；角色描述带声音特征，方便后面配音匹配。
- 优先 10–15 秒带内切的长镜头，内切按剧情节奏，用「第一段(0–4s)…切到(4–8s)…」写明；单镜不超过模型上限。
- 每镜必写三样：场景引用、确切台词或内心独白、景别+角度+运镜。
- 关键帧用 i2i 同时引用元素图和同场景上一镜的关键帧（站位、朝向、表情靠它锁）；镜头视频同时引用元素图与本镜关键帧。
- 图像提示词按「六要素」写成连贯自然语言：风格锚点用具体作者/影片、构图与景别、主光+负补光、单一主色占 90% 的克制调色、渲染质感、潜台词与微表情。
- 视频提示词写变化不写静态：主体+动作、背景+动作、镜头+动作；无台词写「no dialogue」；始终加「no music」「no subtitles」。

## 单图成片（视觉基因拆解） / Single image to film

触发 / Triggers: 一张图、单图、这张图、图生视频、拿这张、图片动起来、让它动、single image、from this image、image to film、image to video、animate this image

- 先做视觉基因拆解：光源类型与主光方向、主/次/点缀色 6:3:1、材质与几何张力、物体遮挡与可动方向；结果只用来指导分镜和视频提示词，不用于生成新图。
- 给导演 3 个一句话方向（如 CG 动画 / TVC / 趣味动画）让他选，再写规格。
- 分镜表按 15 秒一张，每张 7–12 镜，每 3 秒一个视觉焦点、每 7 秒一个高潮运动；长镜放表的中间；必须先给导演确认再登记。
- 只锁原图为唯一参考，禁止生成中间图或新元素；禁止黑场、白场、叠化、淡入淡出。
- 视频按镜序直接生成，分镜表登记后不得改动内容；时间线不单独生成音频。

## 多格分镜图成片 / Multi-panel grid to video

触发 / Triggers: 九宫格、多格、分格、宫格、多镜合成图、grid、multi-panel、contact sheet、multi-cut sheet

- 每个镜头先出一张多格合成图，把该镜内部所有小段放进同一画布，格边界清晰，用印在格上的序号表示故事顺序（格的位置不代表顺序）。
- 同一张合成图里保持同一光源与色温，角色与场景引用元素图，保证跨格一致。
- 镜头视频以这张合成图为参考生成；元素、合成图、视频、音轨之间逐批确认。

## shuohao 小说改编分镜（18 道检查） / shuohao novel storyboard

触发 / Triggers: 小说改编、小说、出分镜、切镜、首帧、拆成每段 15 秒、镜头表检查、大纲、美术设定、novel adaptation、cut list、split into cuts、first-frame keyframes、storyboard validation

- 接力：大纲→角色→美术→剧本→调度→分镜，每步结构化 JSON；分镜不写画风，画风由渲染方附加，色与光按场景锚点。
- 镜头是生成出来的，多切一刀几乎不花钱：段 ≤15 秒，段内每切 2–5 秒；对白用正反打，插入特写，入场三连，每切一个主运镜。
- 同场景同光的镜头成批共享一张环境参考；调度字段写清谁在左谁在右、距离几步。
- 18 道门禁可直接做条件判断：每个 beat 恰好被覆盖一次且有序、段 ≤15s、切 2–5s、对白秒数不超过镜头秒数、集时长在目标 ±15%、单帧 ≤3 人、对白逐字、视频提示词里不出现角色名、构图数值字段齐全。
- 首帧提示词点名角色并用设定图；视频提示词用泛化身份不写名字 —— 图像节点和视频节点是两种方言。

## Action Previs Storyboard Video / Action Previs Storyboard Video

触发 / Triggers: 动作预演、分镜预演、previs、打戏、动作戏、武打分镜、预览、动作设计、action previs、previsualization、fight choreography、storyboard to video、action sequence、stunt、three-view

- Two entry modes (concept vs existing previs frames), PREVIS storyboard frame first then video; model rules for action continuity; 22 Seedance mentions
- 原流程阶段：mode determination (concept->storyboard / storyboard->video) → character three-view registration → spec → previs storyboard images → video generation per shot → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：previs / action sequence 10-15s shots；时长参考 6-15s per shot；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、no-subtitles、shot-continuity。

## Aesthetic to Video / Aesthetic to Video

触发 / Triggers: 审美转视频、氛围视频、风格化视频、美学、意境视频、质感、氛围感、情绪视频、aesthetic video、mood video、vibe、atmospheric、style to video、moodboard、cinematic aesthetic

- Textbook minimal 6-step pipeline: keyframe-first then video, with dependency list and pause points; 0-3s/3-6s micro-timeline
- 原流程阶段：spec → storyboard → keyframe per shot → shot video from keyframe → audio layers → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：aesthetic/mood video ~3min；时长参考 up to 3 minutes；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、chiaroscuro/negative-fill、handheld-micro-shake+film-grain、no-music+no-subtitles、no-subtitles。

## Audio-First Video Creation / Audio-First Video Creation

触发 / Triggers: 音频优先、先配音再出画、声音驱动、对白驱动、旁白视频、先做音频、音频生成视频、audio first、voice-driven video、dialogue-led、audio timeline、narration video、lip-sync from audio、Seed Audio

- Lock shot count/duration before generating audio, then generate whole audio timeline once and cut video to it
- 原流程阶段：spec → initial storyboard for audio arrangement → generate full audio timeline (MultimodalToAudio) → element images → shot videos from audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：audio-led narrative <=120s；时长参考 <=120s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles、shot-continuity。

## Music to video (Uploaded Music) / Music to video (Uploaded Music)

触发 / Triggers: 音乐转视频、上传音乐、歌词MV、MV制作、音乐可视化、唱歌、口型、音乐驱动、music to video、uploaded song、lyric video、MV、beat analysis、singing performance、lip sync、timestamps

- Performance prompt template: Camera Movement + Speaker's Emotion + Speaking State + Specific Physical Actions + optional background events; keyframes chained across shots
- 原流程阶段：music analysis (rhythm, timestamps, lyrics) → spec → storyboard → bind audio layer → elements → keyframe per shot → shot video → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：MV from uploaded track；时长参考 track length；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、ip-likeness-avoidance、lip-sync/dialogue-attribution、no-subtitles、video-prompt-dimensions。

## Narrative Short Film (Voice Reference) / Narrative Short Film (Voice Reference)

触发 / Triggers: 叙事短片、音色参考、配音、剧本转视频、对白短片、角色音色、带台词的短片、narrative short、voice reference、dialogue、script upload、character voice、short film、internal cuts

- Shot format: Scene + Story & Performance (dialogue) + Camera Language; internal cuts with timing markers (Shot1 0-4s...); uploaded script must be followed strictly
- 原流程阶段：script acquisition (upload parse or card-guided collection) → spec → storyboard → elements → voice reference key_element_audio → shots → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：narrative short 30s-5min；时长参考 30s - 5 min；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、handheld-micro-shake+film-grain、natural-language-prompt-formula、no-subtitles、sample-then-full、shot-continuity、timed-cut-markers、user-plot-fidelity。

## Narrative-Driven Aesthetic Video / Narrative-Driven Aesthetic Video

触发 / Triggers: 叙事美学、电影感叙事、氛围叙事、情绪叙事短片、暗调光影、narrative aesthetic、chiaroscuro、negative lighting、cinematic framing、over-the-shoulder、dutch angle、storytelling

- Exact 7-step Flova skeleton; prompt rules: explicit framing/lens (OTS, dutch), heavy negative lighting / chiaroscuro, 0-3s/3-6s structure
- 原流程阶段：spec → storyboard → element images → keyframe per shot → shot video from keyframe → audio layers → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：narrative aesthetic video up to 3 min；时长参考 up to 3 min；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、handheld-micro-shake+film-grain、no-music+no-subtitles、no-subtitles。

## Reference to video-remix / Reference to video-remix

触发 / Triggers: 视频翻拍、复刻视频、同款、参考视频改编、镜头复刻、爆款复刻、换主角、video remix、recreate reference video、same shots new subject、remake、shot breakdown、swap subject

- Preserve reference cut points, shot type, camera movement, framing and rhythm; only swap who/what; natural-language shot descriptions with cut markers (Shot1 0-4s ...)
- 原流程阶段：analyze reference video in detail + key reference frames → spec → storyboard (one-to-one with shot breakdown) → elements + voice reference → shots referencing element images → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不…
- 成片形态：remix of uploaded video；时长参考 reference length；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、handheld-micro-shake+film-grain、no-music+no-subtitles、no-subtitles、timed-cut-markers。

## Script-to-Video (Script upload required) / Script-to-Video (Script upload required)

触发 / Triggers: 剧本转视频、上传剧本、剧本分镜、按剧本生成、提示词草稿、write_media_prompt、script to video、script upload、screenplay、prompt draft、shot list from script、faithful adaptation

- Shot dialogue/narration/action/scene order must equal the script; only technical edits (split <=15s, add cinematography); shot = Scene + Story&Performance + Camera Language with timed cut markers; prompt-draft-before-ge…
- 原流程阶段：script summary → spec → storyboard consistent with script → prompt draft confirmation (write_media_prompt) → element images → shot videos → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：script-driven film；时长参考 each shot <=15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、handheld-micro-shake+film-grain、natural-language-prompt-formula、no-subtitles、timed-cut-markers。

## Single asset to video / Single asset to video

触发 / Triggers: 素材成片、已有素材合成、单素材、把图/音频做成片、素材盘点、B-roll成片、single asset to video、asset inventory、B-roll、build film from assets、continue from generated assets、stitch assets

- Inventory every standalone asset as source of truth before writing spec/storyboard; timed internal cut markers (0-4s / 4-8s)
- 原流程阶段：generate image/video/audio per request → inventory of outputs (source of truth) → analysis → spec → storyboard → shots with timed cut markers → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：film built from existing assets；时长参考 10-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：timed-cut-markers。

## Story-Driven Video - Video Prompt Reuse Storyboard / Story-Driven Video - Video Prompt Reuse Storyboard

触发 / Triggers: 复用提示词、分镜复用、提示词复用、剧情视频、故事驱动、局部重生成、prompt reuse、story-driven video、storyboard prompt reuse、internal cuts、negative space light、regenerate with same prompt

- Shot prompt = scene + per-cut camera language with times; plain-language lens characteristics consistent with locked look; strong chiaroscuro with negative light
- 原流程阶段：spec → storyboard → configure elements → shots reuse prompt → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：story video 10-15s shots；时长参考 10-15s per shot；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：6-core-rules、anchor-frame、chiaroscuro/negative-fill、handheld-micro-shake+film-grain、natural-language-prompt-formula、no-subtitles、timed-cut-markers。

## Story-Driven Video / Story-Driven Video

触发 / Triggers: 故事驱动、叙事视频、剧情短片、故事视频、通用视频、分镜生成、一句话成片、story-driven、narrative video、storyboard、plot video、general video、default pipeline、idea to video

- Minimal baseline: shot size/angle/movement checklist; bind user assets before generating
- 原流程阶段：spec → storyboard → elements → shot videos → audio → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：story video 10-15s shots up to 3 min；时长参考 up to 3 min；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：shot-continuity。
