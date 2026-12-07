<p align="center"><img src="build/icon.png" width="88" alt=""></p>

<h1 align="center">SkillsLab</h1>

<p align="center">
<b>A skill library and a lab for AI video.</b><br>
Learn techniques from great videos, then combine them into your own film: direction, shots, camera, light and sound, planned with you and generated on request.
</p>

<p align="center">
<a href="../../releases/latest">Download for macOS and Windows</a> · <a href="README.zh-CN.md">中文</a>
</p>

![SkillsLab home: say what to make](docs/img/home-en.png)

Each Lab experiment has an editable 3D stage. Open it from the experiment toolbar, or ask the Lab director to place assets, move cameras or edit its timeline. [3D director and private asset setup](docs/DIRECTORX.md)

## Four places

| | |
|---|---|
| **Home** | One box. Say what to make and it opens a Lab experiment; paste a link or drop a video to learn from it. |
| **Skills** | 635 video-generation skills, each with a preview, plus the ones you import. |
| **Lab** | Pick a few videos and skills as a recipe; a director agent plans and makes a longer film with dialogue, sound effects and BGM. |
| **Learn** | Find videos on X → reverse-engineer them shot by shot → distill a `SKILL.md`. |

## Skill library

![The skill library](docs/img/library-en.png)

- **What is in it**: 322 reverse-engineered reference videos (Higgsfield, LibTV competition entries, open-source Seedance videos), 149 director skills, 114 techniques rewritten from open-source prompting guides (MIT / CC BY 4.0, see `resources/skills/oss/THIRD_PARTY.md`), 23 skills distilled per technique cluster, plus genre drafts, craft dimensions and template engines.
- **Previews**: 633 AI-generated stills and 122 short clips with sound. The app carries small thumbnails; full stills and clips load on demand and are cached. Hover a card to play it.
- **Filters**: use (ad, short drama, MV, …), craft (camera, lighting, transitions, sound, …), look, generation pipeline, and the Lab station each skill serves.
- **My skills**: drop a `SKILL.md`, a skill folder or a zip on the page (or press **Import**). It is filed into the same vocabulary at once, by keywords offline and then by the model, and shows up under **Mine**. You can correct the labels; your edits stick.
- Any skill installs into Claude Code with one click.

## Lab

![The Lab: a station with suggestions, and the director's drawer](docs/img/lab-en.png)

- **Recipe**: a few videos and skills, each lending one thing: structure, camera, lighting, sound, look, pacing, genre, acting or transitions.
- **Pipeline**: direction → shots → camera → lighting → sound → generate → cut. The director agent plans all five planning stations from the brief and the recipe, then generates reference images, keyframes and clips with native dialogue and sound effects (Seedance 2.5), makes the BGM separately, and cuts the film: transitions, BGM ducked under speech, loudness normalised.
- **The director's drawer** shows each step while it works (reading the recipe, your taste, direction, shots, camera, light, sound) with what it decided and how long it took. Below that: its full reply, what it changed, what it wrote into the requirement ledger, a plan card (title, acts, mood, cast, what each recipe item lends), questions with the cost of each answer, and paid steps as buttons with an estimate. Tabs show the whole plan and what it remembers.
- **Every station** opens a panel: what this station decided for each shot, one tip about the plan (for example, three locked-off shots in a row, or no colour temperature in the lighting), and library skills ranked for this station with a reason: fills the gap, like your recipe, you use it often, matches your taste, or your own. **+** adds one to the recipe and pre-fills the redo.
- Every cell of the shot list is editable, any version can branch into a new experiment, and nothing paid runs until you press a button.

## My director

![My director: taste, lessons and what it just learned](docs/img/director-en.png)

A personal agent that gets better the more you use the Lab, from your own work only.

- **Taste**: something you ask for in more than one experiment (no subtitles, warm low-saturation colour, slow push-ins) becomes a preference. Evidence counts experiments, not repeats.
- **Lessons**: what goes wrong in generation (low QA scores, refused first frames) becomes a rule such as *problem → what to do instead*.
- Both go into the next plan, marked as defaults that the current brief overrides, and they raise matching suggestions.
- Every few turns and after each film the model tidies the memory: it merges, generalises and drops one-offs. Weight halves after 30 days without a new sighting.
- You see all of it, can switch learning off, forget one item or everything; what you forget is not learned again. It is stored as plain JSON in your workspace.

## Learn: from a video to a skill

1. **Input.** A link (X, YouTube, Bilibili, any `.mp4`), a video file, or one sentence such as *"one-take transitions made with Seedance"*. A sentence sends Claude to search X for you, in a browser window you can watch.
2. **Claude watches it** shot by shot and tells you in two lines what makes it work. A long video is cut into sliding windows first; a video model (gemini-3.8-flash by default) screens them coarse, then fine, for cinematic language, emotional and narrative role, clean cuts, distinctiveness and reproducibility, so Claude studies only the strongest segments.
3. **Output.** Looks right? Press **Make the skill** and you get a skill folder you can install into Claude Code with one click. Not quite? Say what is off in one sentence and it redoes the analysis.

## Install

1. Download from [Releases](../../releases/latest).
   - **macOS**: the `.dmg` for your chip; drag the app to Applications. The build is not notarised yet, so run this once:

     ```sh
     xattr -dr com.apple.quarantine "/Applications/SkillsLab Studio.app"
     ```
   - **Windows 10/11 (x64)**: `SkillsLab-Studio-<version>-setup-x64.exe` installs for your user only, no admin needed. It is not signed yet, so SmartScreen asks once: **More info → Run anyway**. The `…-portable-x64.exe` runs without installing. Windows on ARM runs it under emulation.
2. Open it, pick a model provider (MossHub or another model gateway, Anthropic, OpenAI-compatible, or Gemini) and paste a key; it is stored in the system keychain. With a gateway, enter its /v1 address once under Settings → Generation and the same key also drives image, video and sound generation in the Lab; with another provider add a gateway key there. X scouting needs Anthropic. `ant auth login` or `ANTHROPIC_API_KEY` work too. For segment screening, add an OpenAI-compatible endpoint that accepts video (Settings → Segment screening); without one, videos are analysed whole.
3. Optional: yt-dlp for YouTube and Bilibili links (`brew install yt-dlp` on macOS, `winget install yt-dlp` on Windows). ffmpeg is fetched automatically the first time it is needed (about 30 MB), unless one is already installed.

From source, on any platform: `git clone https://github.com/CristinaKepner/SkillsStudio && cd SkillsStudio && npm install && npm start`.

## What you get

A normal [Agent Skill](https://code.claude.com/docs/en/skills). This one came from a plush-mascot video:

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

Settings → Developer mode shows the raw material behind Learn:

- the scout's live log: every search, every click, every action it was not allowed to take;
- each video's shot track, keyframes and full template card: hook, beats, techniques with the shots that show them, a reconstruction prompt per shot, the likely tools, and what it could not tell;
- segment screening: the coarse score of every window and the five fine scores of the shortlist;
- versions, ratings and review notes, and distilling several cards into one skill;
- shared team libraries over HTTPS or Aliyun OSS;
- every setting: model, effort, keyframes per video, the sites the scout may open.

![Developer mode: segment screening](docs/img/dev-screen.png)

## Batch

The same pipeline runs without the app, for a folder of references:

```sh
node scripts/batch-reverse.mjs --manifest items.jsonl --out runs/ --concurrency 6   # analyse → screen → reverse
node scripts/batch-distill.mjs --runs runs/ --manifest items.jsonl --out distilled/  # one skill per group
```

Each manifest line is `{"id", "file", "label", "note", "meta": {"dataset"}}`. Runs resume where they stopped. Rebuilding the bundled library (ingest → classify → previews → catalog): [docs/SKILL_LIBRARY.md](docs/SKILL_LIBRARY.md).

## Safety, briefly

- The scout is read-only. A click that would like, repost, reply, follow or post is intercepted and needs your yes; the default is no.
- It opens x.com, twitter.com, t.co and twimg.com, and nothing else unless you add a site.
- Videos stay on your computer. A skill carries technique descriptions, your own generalised prompts and a credits file, never the creator's media or their prompt text copied word for word.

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
