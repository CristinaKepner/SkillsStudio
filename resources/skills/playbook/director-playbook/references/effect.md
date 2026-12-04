# 特效模板 / Effect template

固定 1–2 镜的爆款效果配方（破屏、变身、直播机位）；决定一个镜头怎么拍，不决定全片

## Dimensional Screen Break Experience / Dimensional Screen Break Experience

触发 / Triggers: 次元壁、破屏、穿越屏幕、二次元走出屏幕、打破第四面墙、一镜到底、屏幕穿越、screen break、break the fourth wall、dimension crossing、character steps out of screen、POV、water membrane ripple、one-take

- First-person POV with hands in front of lens; liquid-membrane concentric ripple break-through; two plot directions (character pulls me in / I rescue the character); one-take feel
- 原流程阶段：spec → keyframe image → video generation → iterative adjustment；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：POV screen-breaking VFX short ~15s；时长参考 15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：3s-hook/7s-climax。

## Ensemble Intro Animation / Ensemble Intro Animation

触发 / Triggers: 群像介绍、角色介绍动画、合照动起来、多人介绍、人物登场、群像、ensemble intro、group photo to video、character introductions、cast reveal、group image animation

- Continuous Chinese paragraph prompts with no segment tags or timestamps; one group image -> one video
- 原流程阶段：image analysis (character recognition report) → parameter confirmation → per-character shots → prompt synthesis → video generation；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：ensemble intro per group image；时长参考 4s per character；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：3s-hook/7s-climax、anchor-frame、ip-likeness-avoidance。

## FPV Tour / FPV Tour

触发 / Triggers: FPV、穿越机、第一视角飞行、无人机穿越、穿梭、飞行镜头、沉浸式穿越、漫游、FPV、drone flythrough、fly-through、first person flight、traversable structure、aerial tour、flight path

- Find traversable structures (doorways, arches, gaps) in the reference, design a flight path; extract speed/altitude rhythm from reference video
- 原流程阶段：reference analysis (traversable structures, light) → flight path design → media generation → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：FPV flythrough 15s；时长参考 15s；单镜不超过所选模型上限，超了先拆拍。

## INS Subject-Anchor Zoom Transitions / INS Subject-Anchor Zoom Transitions

触发 / Triggers: INS转场、推拉转场、街拍、主体锚点、穿搭短视频、变焦转场、Instagram、时尚街拍、Instagram、zoom transition、push pull、subject anchor、street style、outfit video、8s 6 shots、match cut

- Single character image as sole identity anchor; do not reuse static image as video; 6 shots in 8s via push/pull transitions; character consistency > background complexity
- 原流程阶段：confirm input asset → character anchor analysis (face/hair/clothing/accessories) → full-body expansion → six-shot design with push/pull transitions → media generation；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：8s 9:16 six-shot outfit/street clip；时长参考 8s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、no-subtitles、shot-continuity、user-plot-fidelity。

## Image-to-Beat Motion Video / Image-to-Beat Motion Video

触发 / Triggers: 卡点视频、踩点、图片变卡点、节拍视频、BPM、鬼畜卡点、TVC卡点、节奏剪辑、beat sync、image to beat、BPM、rhythm edit、glitch、trap、TETO、product TVC beat

- BPM-banded prompt examples (>120 EDM, 80-120 pop, <80 lo-fi, 93BPM dark trap); subject-type labeling (ANIMAL ground-level tracking, VEHICLE low look-up); dull-light detection; handheld micro-shake
- 原流程阶段：spec (mode TETO vs product TVC) → reference analysis & subject labeling → music (text_to_instrumental) → segments by BPM → video generation → super resolution → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：beat-synced clip 18-30s 9:16；时长参考 18s (30s TVC)；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：handheld-micro-shake+film-grain、no-music+no-subtitles、no-subtitles、shot-continuity。

## Immersive Handheld Tracking Shot / Immersive Handheld Tracking Shot

触发 / Triggers: 手持跟拍、沉浸式、FPV跟拍、过肩跟拍、一镜到底、现实主义对话、手持镜头、handheld tracking、FPV over-the-shoulder、immersive、one-shot mode、dialogue scene camera、realistic cinematic、lip-sync

- Mandatory handheld/FPV dynamic, real-scene lighting, dialogue camera diversification, emotional-dialogue realism, locked dialogue attribution, cross-shot continuity; crowd prompts rules
- 原流程阶段：spec (fpv_mode, one_shot_mode, subtitles off, BGM off) → script emotion -> physical action + camera → storyboard confirm → character identity board → scene+character fusion prompts → shot videos (MultiModalToVideo…
- 成片形态：realistic cinematic dialogue scenes up to 5+ min；时长参考 5-15s shots；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：anchor-frame、handheld-micro-shake+film-grain、lip-sync/dialogue-attribution、no-music+no-subtitles、no-subtitles、shot-continuity。

## Into the World Cup / Into the World Cup

触发 / Triggers: 世界杯、足球、倒挂金钩、穿越屏幕、球星、足球特效、足球短片、进球、World Cup、football、soccer、bicycle kick、bullet time kick、TV screen breakout、over-the-shoulder、goal

- Two-shot spacetime transition template: OTS viewer pulled through TV (liquid mercury screen, white flash) then 7s extreme bullet-time bicycle kick; character locked by image reference tag
- 原流程阶段：character acquisition (upload or AI) → feature/costume extraction → spec → shot 1 (TV break-out, 3s) → shot 2 (11s, bullet-time kick) → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：2-shot football fantasy 14s；时长参考 3s + 11s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles。

## Korean Baseball Live TV Broadcast Shots (Personalized) / Korean Baseball Live TV Broadcast Shots (Personalized)

触发 / Triggers: 棒球直播、韩国棒球、直播镜头、转播画面、看台观众、把我放进直播、体育转播、baseball broadcast、live TV、stadium crowd、kiss cam、broadcast name tag、sports broadcast、sideline、personalized

- Two-step still -> video with screenshot as start_frame; broadcast look: telephoto, evening stadium light, slight compression/interlacing grain, natural crowd gaze
- 原流程阶段：precheck (selfie + name tag) → broadcast screenshot (GPT Image 2) → 15s sideline video from screenshot as start_frame；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：15s broadcast clip + still；时长参考 15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、no-music+no-subtitles、no-subtitles。

## NBA Live TV Broadcast Shots (Personalized Customization) / NBA Live TV Broadcast Shots (Personalized Customization)

触发 / Triggers: NBA、篮球直播、场边直播、转播镜头、球场观众、直播画面、把我放进NBA、NBA broadcast、courtside、live TV、sports broadcast look、crowd shot、broadcast nameplate、personalized

- Broadcast look: telephoto feel, arena light, slight compression/interlacing, natural glance behavior (court -> camera -> court)
- 原流程阶段：precheck (selfie + nameplate) → broadcast still (GPT Image 2) → 15s video using still as start_frame；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：15s courtside broadcast clip；时长参考 15s；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：ip-likeness-avoidance、no-music+no-subtitles、no-subtitles。

## Star in Any Video / Star in Any Video

触发 / Triggers: 换脸、换人、替换角色、视频换主角、换背景、主角替换、二创、人物替换、face swap、character replacement、star in video、background swap、subject replace、video editing replace、camera movement inheritance

- Camera movement inheritance is highest priority (frame-aligned to original); dynamic color matching of replaced region to original tonality
- 原流程阶段：mode confirmation → shot list analysis table of source video → parameters → storyboard per source segment → generation → assembly；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：replacement of subject in uploaded video；时长参考 source length；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：lip-sync/dialogue-attribution、no-subtitles、shot-continuity。

## Themed Transformation Effects Video / Themed Transformation Effects Video

触发 / Triggers: 十二生肖、星座、变身特效、主题变身、五行、系列角色、转场变身、12星座、zodiac、transformation effects、12 signs、five elements、themed series、360 orbit camera、character group

- Dynamic prompt assembly framework with a fixed camera-move order ending in 360 orbit slow zoom to face with line; unified character base (contact lens colors fixed, prohibit red/white eyes)
- 原流程阶段：grouping system + theme collection → unified character and style base → dynamic prompt assembly → video generation；每个阶段停下让导演确认，已有素材先绑定不重做。
- 成片形态：15s transformation clips in a series；时长参考 15s each；单镜不超过所选模型上限，超了先拆拍。
- 该技能原文里反复出现的规则块：no-music+no-subtitles、no-subtitles。
