# Prior art: video reverse-engineering, remakes, and "anything → skill"

Researched 2026-12-06 from the projects' own READMEs and the GitHub API (star counts are from that day). Written for whoever decides what SkillsLab does next.

## What the popular projects have in common

1. **One input on the first screen.** Every widely starred "reverse / clone / remake" project takes exactly one thing: a screenshot ([screenshot-to-code](https://github.com/abi/screenshot-to-code), 81.6k★), a URL ([open-lovable](https://github.com/firecrawl/open-lovable), 29.0k★; [ai-website-cloner-template](https://github.com/JCodesMore/ai-website-cloner-template), 40.7k★ — `/clone-website <url>`), a repo ([GitReverse](https://github.com/filiksyos/gitreverse), 2.1k★ — even the URL path `/owner/repo` is the interface), or a video path ([rea-video](https://github.com/JuneYaooo/rea-video), 16.5k★). Options come later, if at all.
2. **Agent-native distribution.** The fastest-growing ones are not apps you open but instructions you paste into Claude Code or Codex: *"Install https://github.com/JuneYaooo/rea-video, then break down this video: /path/to/video.mp4"*. They also ship as plugins (`claude plugin install …`, `npx skills add …`): rea-video, ai-website-cloner-template, [Popost](https://github.com/PopostAI/popost), [HyperFrames](https://github.com/heygen-com/hyperframes) (96.4k★).
3. **Two outputs, for two readers.** rea-video writes `report.html` for the person and `VIDEO.md`, a layered file an agent reads only as deep as a question needs. [video-prompt-reverse](https://github.com/LunarXuan/video-prompt-reverse) writes `prompt_zh.txt`, `prompt_en.txt`, a timeline and an evidence gallery.
4. **Evidence and stated limits.** rea-video publishes an accuracy table (how-it-was-made calls, weighted by shot duration, on tuning and holdout sets). video-prompt-reverse keeps SHA-256-checked evidence frames and timestamped contact sheets, and labels uncertain items instead of guessing focal lengths. Anijam's page states outright that no tool can read the original prompt out of a video file ([anijam.ai](https://www.anijam.ai/tools/video-to-prompt/)).
5. **Target-model awareness.** video-prompt-reverse compiles different prompts for Seedance, Kling, Hailuo, Veo, Wan and Sora, and splits text-to-video, image-to-video and first/last-frame modes (in I2V it strips static appearance, which the first frame already fixes). rea-video's remake plans follow the model the user names.
6. **Remake = keep the structure, swap the content.** Popost's whole prompt is *"Reference video: LINK. Remake this viral video, following its style, structure, and hook. My content: …"*. video-prompt-reverse's style-transfer mode removes people, brands, logos and plot and keeps only camera, pacing and light.
7. **Before/after up front.** Popost and rea-video lead their READMEs with reference-versus-remake clips and the source post's view counts.

## Project notes

| Project | Input → output | Notable choices |
|---|---|---|
| [JuneYaooo/rea-video](https://github.com/JuneYaooo/rea-video) · 16.5k★ · Apache-2.0 | Video file → report + VIDEO.md | Classifies every shot as live, AI, avatar, 3D, code or screen capture; captions to SRT/ASS; audio (voice, BPM, SFX); remakes live in a sister project, capsule-cinema |
| [LunarXuan/video-prompt-reverse](https://github.com/LunarXuan/video-prompt-reverse) · 109★ · MIT | Video → shot-spec JSON → per-model prompt pack | Four modes (full remake, style transfer, fix one shot by comparing your render with the reference, closed-loop auto-regeneration); stdlib-only scripts with a schema validator |
| [PopostAI/popost](https://github.com/PopostAI/popost) · MIT-like | Link + one-sentence brief → editable remake | 200+ templates; the result stays editable as layers and a timeline |
| [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) · 96.4k★ | Prompt, footage or a reference video → editable video project | A `/reverse-any-video` skill; ~450 ready-made blocks |
| [abi/screenshot-to-code](https://github.com/abi/screenshot-to-code) · 81.6k★ | Screenshot or screen recording → code | Hosted version for zero setup; several models compared per generation |
| [JCodesMore/ai-website-cloner-template](https://github.com/JCodesMore/ai-website-cloner-template) · 40.7k★ | URL → Next.js app | Setup is a sentence pasted into the agent; the skill runs Map → Observe → … |
| [firecrawl/open-lovable](https://github.com/firecrawl/open-lovable) · 29.0k★ | URL → React app | One URL field; many provider keys are optional |
| [filiksyos/gitreverse](https://github.com/filiksyos/gitreverse) · 2.1k★ | Repo → the one prompt that could have built it | Shareable result URLs; a cached public library |
| [yusufkaraaslan/Skill_Seekers](https://github.com/yusufkaraaslan/Skill_Seekers) · 15.4k★ · MIT | 18 source types, including video → packaged skill | `create` → `package --target claude`; a community registry of configs |
| [anthropics/skills](https://github.com/anthropics/skills) · 204.9k★ | — | The SKILL.md format and the skill-creator skill |
| [LearnPrompt/awesome-seedance](https://github.com/LearnPrompt/awesome-seedance) · 2.8k★ | Curated prompts | "Evidence-led": 1000+ cases traced to their original posts, re-tested across models |

Commercial tools in the same space, from their own pages: Felo's video-to-prompt splits a public link into shots and writes a prompt per shot, with a separate one-click remake ([felo.ai](https://felo.ai/video/video-to-prompt)); TransClipper analyses structure, hook and script from a link ([theresanaiforthat.com](https://theresanaiforthat.com/ai/transclipper/)); an n8n template does the same with Gemini 2.5 Pro ([n8n.io](https://n8n.io/workflows/6104-clone-viral-tiktok-and-instagram-reels-with-apify-and-gemini-25-pro/)).

## Where SkillsLab stands

**Adopted.** One input box, results as cards, everything else behind developer mode (patterns 1, 3). A per-shot reconstruction prompt with keyframes as evidence, and an explicit "could not tell" list (4). Output as a skill rather than a one-off prompt, which none of the video projects above do: they produce a prompt or a remake for *this* video, while SkillsLab produces a reusable procedure for the *technique*, credited to its source. Remake-style generalisation: templates use placeholders, never the creator's text (6).

**Not yet, in rough order of value:**

1. **Ship as a Claude Code plugin and a CLI** (pattern 2). Analysis, reverse engineering and distillation are already plain Node modules; only the X scout needs Electron. A `skillslab reverse <link|file>` command plus a plugin manifest would let people use it without installing an app.
2. **Target-model output** (5): let the skill's prompt templates come in Seedance / Kling / Veo / Wan flavours, and split T2V, I2V and first/last-frame variants, exporting the first and last frame per shot.
3. **An accuracy table** (4): a small labelled set of videos and a published score for shot timing and technique recall.
4. **Before/after in the README** (7): a reference clip next to a video made with the distilled skill.
5. **Audio**: the model cannot hear the video today; rea-video separates voice, music BPM and sound effects.
