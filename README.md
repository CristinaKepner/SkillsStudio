<p align="center"><img src="build/icon.png" width="88" alt=""></p>

<h1 align="center">SkillsLab</h1>

<p align="center">
<b>Turn a great video into a skill Claude can use.</b><br>
Paste a link, drop a video, or say what you want to learn. Get back a <code>SKILL.md</code>.
</p>

<p align="center">
<a href="../../releases/latest">Download for macOS</a> · <a href="README.zh-CN.md">中文</a>
</p>

![SkillsLab: one input, one list of results](docs/img/home-en.png)

## How it works

1. **Input.** A link (X, YouTube, Bilibili, any `.mp4`), a video file dropped on the window, or one sentence such as *"one-take transitions made with Seedance"*. A sentence sends Claude to search X for you, in a browser window you can watch.
2. **Claude watches it** shot by shot, and tells you in two lines what makes it work. A long video is first cut into fixed sliding windows; a video model (gemini-3.8-flash by default) screens them coarse, then fine, for cinematic language, emotional and narrative role, whether the cut is clean, distinctiveness and reproducibility, so Claude studies only the strongest segments.
3. **Output.** Looks right? Press **Make the skill** and you get a skill folder you can install into Claude Code with one click. Not quite? Say what is off in one sentence, and it redoes the analysis.

The top bar has four places: **Home**, **Library**, **Lab** and **Learn** (find on X → reverse-engineer → distill). Logs and raw cards sit in [developer mode](#developer-mode).

## Skill library and Lab

- **Library**: 400+ video-generation skills, reverse-engineered from Higgsfield, LibTV competition entries and open-source Seedance videos, distilled per technique cluster, rewritten from open-source prompting guides (MIT / CC BY 4.0, see `resources/skills/oss/THIRD_PARTY.md`), plus director and craft rules. Every skill has an AI-generated preview still or a preview clip with sound, and filters by use, craft, look and pipeline.
- **Lab**: pick a few videos and skills as a recipe (each lends its structure, camera, lighting, sound or look). The director agent plans direction, shots, camera, lighting and sound (dialogue, SFX, BGM), generates references, keyframes and clips with native audio, makes the BGM separately, and cuts the film: transitions, BGM ducked under speech, loudness normalised. Every cell of the shot list is editable; any step can branch into a new experiment. Paid generation runs only when you press a button.
  - The director's drawer shows each step as it runs (recipe, memory, direction, shots, camera, light, sound) with what it decided, the plan in full, and what it wrote down.
  - Every pipeline node has a tip about the current plan (say, three static shots in a row) and suggested library skills for that station, each with a reason (fills the gap, like your recipe, you use it often, yours).
- **My skills**: drop a SKILL.md, a skill folder or a zip on the library; it is filed into the same vocabulary straight away (offline guess, then the model) and the Lab suggests it like any other. You can correct the labels.
- **My director**: a personal agent that learns from your experiments. What you ask for in more than one experiment becomes your taste; what goes wrong in generation (low QA scores, refused first frames) becomes a lesson. Both go into the next plan. It fades what you stop asking for, can tidy itself with the model, and you can see, switch off or forget any of it.

Pipeline and storage: [docs/SKILL_LIBRARY.md](docs/SKILL_LIBRARY.md).

## Install

1. Download from [Releases](../../releases/latest).
   - **macOS**: the `.dmg` for your chip; drag the app to Applications. The build is not notarised yet, so run this once:

     ```sh
     xattr -dr com.apple.quarantine "/Applications/SkillsLab Studio.app"
     ```
   - **Windows 10/11 (x64)**: `SkillsLab-Studio-<version>-setup-x64.exe` installs for your user only, no admin needed. It is not signed yet, so SmartScreen asks once: **More info → Run anyway**. The `…-x64.zip` is the same app without an installer. Windows on ARM runs it under emulation.

2. Open it, pick a model provider (MossHub, Anthropic, OpenAI-compatible or Gemini) and paste a key; it is stored in the system keychain. With a model gateway such as MossHub, enter its /v1 address once under Settings → Generation and the same key also drives image, video and sound generation in the Lab; with another provider add a gateway key there. X scouting needs Anthropic. `ant auth login` or `ANTHROPIC_API_KEY` work too. For segment screening, add an OpenAI-compatible endpoint that accepts video (Settings → Segment screening); without one, videos are analysed whole.
3. Optional: yt-dlp for YouTube and Bilibili links (`brew install yt-dlp` on macOS, `winget install yt-dlp` on Windows). ffmpeg ships with the app.

From source, on any platform: `git clone https://github.com/CristinaKepner/SkillsStudio && cd SkillsStudio && npm install && npm start`.

## What you get

A normal [Agent Skill](https://code.claude.com/docs/en/skills). This one came from the cat video in the screenshot:

```text
plush-mascot-city-switch/
├── SKILL.md                         when to use it, the workflow, QA checklist, pitfalls
├── templates/prompts.md             prompts with {placeholders}, not the creator's text
├── references/consistency-playbook.md
├── references/source-notes.md
├── references/sources.md            credits: who made the reference and where it was posted
└── provenance.json                  version, model, your rating and notes
```

After **Install into Claude Code** it lives in `~/.claude/skills/`, and Claude loads it whenever a request matches its description. Skills hold documents and data only; SkillsLab never writes scripts generated from web content into one.

## Developer mode

Settings → Developer mode shows what the home screen hides:

- the scout's live log: every search, every click, every action it was not allowed to take;
- each video's shot track, keyframes and full template card: hook, beats, techniques with the shots that show them, a reconstruction prompt per shot, the likely tools, and what it could not tell;
- segment screening: the coarse score of every window and the five fine scores of the shortlist;
- versions, ratings and review notes, and distilling several cards into one skill;
- the bundled library of 219 skills — 149 director skills, seven craft dimensions, genre workflows, two template engines, 40 template cards reverse-engineered from Higgsfield and LibTV videos and skills distilled from them — and shared team libraries over HTTPS or Aliyun OSS;
- every setting: model, effort, keyframes per video, the sites the scout may open.

![Developer mode: segment screening](docs/img/dev-screen.png)

## Batch

The same pipeline runs without the app, for a folder of references:

```sh
node scripts/batch-reverse.mjs --manifest items.jsonl --out runs/ --concurrency 6   # analyse → screen → reverse
node scripts/batch-distill.mjs --runs runs/ --manifest items.jsonl --out distilled/  # one skill per group
```

Each manifest line is `{"id", "file", "label", "note", "meta": {"dataset"}}`. Runs resume where they stopped.

## Safety, briefly

- The scout is read-only. A click that would like, repost, reply, follow or post is intercepted and needs your yes; the default is no.
- It opens x.com, twitter.com, t.co and twimg.com, and nothing else unless you add a site.
- Videos stay on your Mac. A skill carries technique descriptions, your own generalised prompts and a credits file, never the creator's media or their prompt text copied word for word.

Details: [docs/SECURITY.md](docs/SECURITY.md).

## Related projects

SkillsLab stands on ideas from these. Stars as of 2026-12-06.

| Project | What it does | What we took |
|---|---|---|
| [rea-video](https://github.com/JuneYaooo/rea-video) · 16.5k★ | Reverse-engineers any video shot by shot; a report for you and a VIDEO.md for your AI | Two outputs: a short summary for you, a SKILL.md for Claude; saying plainly what cannot be told |
| [video-prompt-reverse](https://github.com/LunarXuan/video-prompt-reverse) · 109★ | Video → shot specs, evidence frames, prompts per target model | A reconstruction prompt per shot, with keyframes as evidence |
| [Popost](https://github.com/PopostAI/popost) · [HyperFrames](https://github.com/heygen-com/hyperframes) 96.4k★ | Remake a viral video with your own content | Keep the structure and the hook, swap the content |
| [screenshot-to-code](https://github.com/abi/screenshot-to-code) 81.6k★ · [ai-website-cloner-template](https://github.com/JCodesMore/ai-website-cloner-template) 40.7k★ · [open-lovable](https://github.com/firecrawl/open-lovable) 29.0k★ · [GitReverse](https://github.com/filiksyos/gitreverse) 2.1k★ | One screenshot, URL or repo in; one rebuilt thing out | A single input box and nothing else on the first screen |
| [Skill Seekers](https://github.com/yusufkaraaslan/Skill_Seekers) 15.4k★ · [anthropics/skills](https://github.com/anthropics/skills) 204.9k★ | Docs, repos, PDFs → skills; the SKILL.md format and skill-creator | Skills as the output format |

Notes on how each one works, and what we have not borrowed yet: [docs/PRIOR_ART.md](docs/PRIOR_ART.md).

## More

[Architecture](docs/ARCHITECTURE.md) · [Shared skill libraries](docs/SHARED_LIBRARY.md) · [Contributing](CONTRIBUTING.md) · [Notice and credits](NOTICE.md)

MIT licensed. Not affiliated with Anthropic, X, or any model provider.
