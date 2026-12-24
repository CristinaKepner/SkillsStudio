<p align="center"><img src="build/icon.png" width="88" alt=""></p>

<h1 align="center">SkillsLab</h1>

<p align="center">
<b>A skill library and a lab for AI video.</b><br>
Learn techniques from great videos, then combine them into your own film, or cut the footage you shot: direction, shots, camera, light and sound, planned with you and generated on request.
</p>

<p align="center">
<a href="../../releases/latest">Download for macOS and Windows</a> · <a href="README.zh-CN.md">中文</a>
</p>

![SkillsLab home: say what to make](docs/img/home-en.png)

Each Lab experiment has an editable 3D stage. Open it from the experiment toolbar, or ask the Lab director to place assets, move cameras or edit its timeline. [3D director and private asset setup](docs/DIRECTORX.md)

**[Reconstruction Agent](docs/RECONSTRUCTION.md)** turns footage or recorded camera tracks into an editable 4D scene. In the 3D long-form library, explore a shot, compare it with the source, transfer its camera move, or render the edited sequence. The source branch includes ten film excerpts and ten complete long-form whitebox timelines.

**[Mobile scene editor](docs/RECONSTRUCTION.md#在手机上试用)** runs in a WebGL 2 browser. Use `npm run build:mobile` and serve `dist/mobile` over HTTPS. Import a clip on-device or open a desktop scene JSON, inspect all cameras in one set, move a shared prop, and calibrate a single camera. Automatic reconstruction omits people. The desktop app retains previously authored figures.

The optional private build (`npm run build:mobile:service`) can use Gemini to reconstruct sets and props after per-clip consent. It supports clips up to 120 seconds and 12 shots. Configure owner-only access and the server-side model gateway before deploying. See the [deployment guide](docs/RECONSTRUCTION.md#部署选项).

**[Personal Agent on iPhone](docs/IPHONE.md)** turns a goal and a short note into a shooting list. Rehearse a shot or the entire plan in 3D, compare camera moves, adopt them and undo them together. On import, the locally built app can reconstruct on-device or, with per-video consent, send sampled frames to GPT-6.3 Astra via ChatGPT or Gemini 3.8 Flash via a user-configured gateway. The [Blender lab](docs/STORY-LAB.md) renders the same scene format, verifies camera motion and can train a small local move policy. Run `npm ci --ignore-scripts` and `npm run build:ios`, then open `ios/SceneStudio.xcodeproj` in Xcode 26. The app targets iOS 17 and later.

## Five places

| | |
|---|---|
| **Home** | One box. Say what to make and it opens a Lab experiment; paste a link or drop a video to learn from it; or start from the videos you shot. |
| **Skills** | 635 video-generation skills, each with a preview, plus the ones you import. |
| **Lab** | Pick a few videos and skills as a recipe; a director agent plans and makes a longer film with dialogue, sound effects and BGM. Footage you shot gets a cut bench instead: AI picks what to keep, the pauses are cut, a package goes on top. |
| **Assets** | Characters, settings and props you reuse across experiments; finished films are collected here. |
| **Learn** | Find videos on X → reverse-engineer them shot by shot → distill a `SKILL.md`. |

## Skill library

![The skill library](docs/img/library-en.png)

- **What is in it**: 322 reverse-engineered reference videos (Higgsfield, LibTV competition entries, open-source Seedance videos), 149 director skills, 114 techniques rewritten from open-source prompting guides (MIT / CC BY 4.0, see `resources/skills/oss/THIRD_PARTY.md`), 23 skills distilled per technique cluster, plus genre drafts, craft dimensions and template engines.
- **Previews**: 633 AI-generated stills and 122 short clips with sound. The app carries small thumbnails; full stills and clips load on demand and are cached. Hover a card to play it.
- **Filters**: use (ad, short drama, MV, …), craft (camera, lighting, transitions, sound, …), look, generation pipeline, and the Lab station each skill serves.
- **My skills**: drop a `SKILL.md`, a skill folder or a zip on the page (or press **Import**). It is filed into the same vocabulary at once, by keywords offline and then by the model, and shows up under **Mine**. You can correct the labels; your edits stick.
- Any skill installs into Claude Code with one click.

## Lab

![The Lab: the camera station open, and the director's drawer](docs/img/lab-en.png)

- **Recipe**: a few videos and skills, each lending one thing: structure, camera, lighting, sound, look, pacing, genre, acting or transitions.
- **Pipeline**: direction → cast → shots → camera → lighting → sound → generate → cut. The director agent plans every planning station from the brief and the recipe, then generates reference sheets, keyframes and clips with native dialogue and sound effects (Seedance 2.5), makes the BGM separately, and cuts the film.
- **Remotion shots (developer feature)**: ask for, say, *an animation explaining the phases of the moon, no video model at all*, and it is planned, made and cut as usual. One Claude Code session writes all the code shots of a project; they are silent and use Claude text credits. Needs Docker and the [local animation runtime](runtime/remotion/README.md), which installers do not include; without it no shot is routed to Remotion. Remotion has its own license: check it before commercial use.
- **The same people, a story that holds**: every character has a fixed identity and outfit, and keyframes are drawn from their reference sheets, so faces do not drift; QA checks each clip against the sheets. Each shot records the story beat and every character's state (outfit, mood, what they hold, where they are); an outfit change with no reason or a prop that vanishes is flagged, and one click repairs the plan.
- **Cast station**: lock a reference sheet, take one from a shot you like, redraw it, or pick a look from 427 characters found in the reference videos; save any character to Assets and cast it again later.
- **Web search**: when a brief names a product, brand, person or style the project knows nothing about, or needs current facts, the director searches first, through the search your model service provides (GPT, Claude or Gemini). Its queries and sources are listed under the reply, and the findings go into the plan. Settings can turn it off.
- **The cut**: when the BGM has a clear beat, cuts land on beats and the film ends on a bar; brightness is matched shot to shot, levels are evened out, and a clip of a different shape (a phone video in a 16:9 film) sits whole over a blurred fill. Export the edit to Final Cut Pro or DaVinci Resolve as FCPXML.
- **The director's drawer** shows each step while it works (reading the recipe, your taste, direction, shots, camera, light, sound) with what it decided and how long it took. Below that: its full reply, what it changed, what it wrote into the requirement ledger, a plan card (title, acts, mood, cast, what each recipe item lends), questions with the cost of each answer, and paid steps as buttons with an estimate. Tabs show the whole plan and what it remembers.
- **Every station** opens the same four parts, top to bottom:
  - **Now**: what the station decided, one line per shot; the shots the tip is about are marked. Click a line to open the shot.
  - **The tip and its fixes**: one observation about the plan (three locked-off shots in a row, no colour temperature in the lighting…) with the three library skills that answer it.
  - **Change it**: **Use** puts a skill into the box as a chip; add a sentence if you like and **Redo** once. The Make station has the paid buttons here, the Cut station the free re-cut.
  - **More skills**, folded away: grouped by why (answers the tip, like your recipe, you use it, your taste, yours, close to this film), each with its reason in words, e.g. *like "Center framing" in your recipe* or *you used it 3 times*.
- Every cell of the shot list is editable, any version can branch into a new experiment, and nothing paid runs until you press a button.

## Your own footage

![Make a film from my footage](docs/img/footage-en.png)

Talked to camera for seven minutes and want one? Shot a trip and want a vlog? Start from **Make a film from my footage** on Home. Nothing is generated: the film is cut from your clips in three steps, and you can check each one.

1. **AI picks the content.** Each clip's sound is measured every 10 ms to find where someone talks, to a hundredth of a second, and a listening model writes down the words of each stretch, marking "um", breaths and noise. A model then reads the transcript sentence by sentence, each with an id, plus what the silent clips show, and returns a paper edit: which sentences to keep and in what order, which picture goes over which sentence, where scenery stands on its own, chapters and words to highlight. It keeps the last good take of anything said twice and drops what goes nowhere. It names ids only, never times, so no cut lands mid-word.
2. **The pauses are cut by the sound.** Each kept sentence is cut at its own pauses: breaths and filler go, and pauses close down to **Natural**, **Tight** or **Fast** (anything over 0.5, 0.28 or 0.15 s), with a little room left so speech doesn't sound clipped. Cuts land on whole frames with the sound to match, so a hundred jump cuts stay in sync.
3. **A fixed package goes on top.** Captions from the transcript, a title, chapter cards, music ducked under the talk and even loudness, from a template: **Talk · white captions**, **Vlog · light**, **Explainer · highlights** or **Cut only**. A skill you import that carries a `packaging.json` (with its own logo, intro, outro, music or `.cube` look) becomes a package too. Every export comes with an `.srt`.

![The cut bench](docs/img/footage-lab-en.png)

On the **cut bench** you can untick a sentence (ticking it again puts it back where it was), click its words to fix a caption, put a picture over it, move it up or down, switch the pause setting, package or music, rename the film, or write *shorter, only the how-to parts* and let the AI pick again. Then **Cut again**. Cutting happens on your computer and costs nothing.

- Your clips stay where they are; nothing is copied, and your footage never goes to video generation.
- Without a generation key the talk is still found and the pauses still cut, without captions.
- Your own agent can do the picking: `cut_read` gives it the transcript by id, `cut_write` sets the cut ([below](#your-own-agent-account)).
- How it works: [docs/design/2026-12-footage-cut.md](docs/design/2026-12-footage-cut.md).

## My director

![My director: taste, lessons and what it just learned](docs/img/director-en.png)

A personal agent that gets better the more you use the Lab, from your own work only.

- **Taste**: something you ask for in more than one experiment (no subtitles, warm low-saturation colour, slow push-ins) becomes a preference. Evidence counts experiments, not repeats.
- **Lessons**: what goes wrong in generation (low QA scores, refused first frames) becomes a rule such as *problem → what to do instead*.
- Both go into the next plan, marked as defaults that the current brief overrides, and they raise matching suggestions.
- Every few turns and after each film the model tidies the memory: it merges, generalises and drops one-offs. Weight halves after 30 days without a new sighting.
- You see all of it, can switch learning off, forget one item or everything; what you forget is not learned again. It is stored as plain JSON in your workspace.

## Your own agent account

![Settings: direct with your own agent account](docs/img/agent-en.png)

The director can be your own Claude or ChatGPT instead of a key you paste in. Under **Settings → Models & accounts** pick one of three: **MossHub** (one key for chat, images, video and sound), **your own API key** (Anthropic, OpenAI, Gemini or any compatible endpoint), or **my agent account**.

- **How it connects**: Settings walks you through three steps. Open the local connection: SkillsLab listens for MCP on 127.0.0.1. Add it to your agent: **Claude Desktop** in one click (its config is written for you, the old file backed up), **Claude Code** with one copied command, **Codex** with a few copied lines for `~/.codex/config.toml`. Then just ask it. Each step turns green when it's done. ChatGPT on the web and desktop cannot reach your computer yet; use Codex.
- **What it can do**: create and read experiments, write the whole plan (director, characters, every shot), change a shot, check continuity and cost, search and read the skill library, look at keyframes and the finished film, read a footage cut's transcript and set the cut (`cut_read`, `cut_write`), and leave notes in the experiment's chat, marked with who wrote them.
- **Money stays your call**: before anything is generated, SkillsLab shows the estimate in a dialog and waits for your yes.
- **Your account stays yours**: SkillsLab never signs in to or stores your Claude or ChatGPT account; your agent connects to SkillsLab, and its usage counts against your own plan. The connection only accepts this computer, needs a token (kept in the system keychain, shown masked) and refuses requests from web pages. **New token** cuts off every earlier setup.
- Pictures, video and music still need a generation key (MossHub or another gateway). Cutting your own footage works without one; with one, it is also transcribed and captioned.

## Conversation traces

Off by default. Turn on **Settings → Data → Keep full conversation traces** and every step you take in the Lab (a director turn, a redo, a continuity fix, looking at footage, a generation job) is kept as a *turn* in `lab/<experiment>/traces/<day>.jsonl`:

- every model call inside it: the complete request, the model's raw reply (with its thinking when the service returns it), token usage and time;
- web searches, the director's decision (edits, proposals, what to search), and every tool call from your own agent;
- images and sound only by size; keys and tokens are never written.

Tracing never changes what is sent. Everything stays on your computer. **Export** packs it in one zip with each experiment's chat and plan, the scouting logs, the My director memory and a manifest describing the format; **Clear** deletes the traces and nothing else.

## Learn: from a video to a skill

1. **Input.** A link (X, YouTube, Bilibili, any `.mp4`), a video file, or one sentence such as *"one-take transitions made with Seedance"*. A sentence sends Claude to search X for you, in a browser window you can watch.
2. **Claude watches it** shot by shot and tells you in two lines what makes it work. A long video is cut into sliding windows first; a video model (gemini-3.8-flash by default) screens them coarse, then fine, for cinematic language, emotional and narrative role, clean cuts, distinctiveness and reproducibility, so Claude studies only the strongest segments.
3. **Output.** Looks right? Press **Make the skill** and you get a skill folder you can install into Claude Code with one click. Not quite? Say what is off in one sentence and it redoes the analysis.

## Install

1. Download from [Releases](../../releases/latest).
   - **macOS**: the `.dmg` for your chip; drag the app to Applications. It is signed and notarised.
   - **Windows 10/11 (x64)**: `SkillsLab-Studio-<version>-setup-x64.exe` installs for your user only, no admin needed. It is not signed yet, so SmartScreen asks once: **More info → Run anyway**. The `…-portable-x64.exe` runs without installing. Windows on ARM runs it under emulation.
2. Open it and choose who directs: paste a MossHub key (one key for everything), your own API key (Anthropic, OpenAI-compatible or Gemini), or connect your own agent account ([above](#your-own-agent-account)). Keys are stored in the system keychain. With a gateway, enter its /v1 address once under Settings → Pictures & sound and the same key also drives image, video and sound generation in the Lab; with another provider add a gateway key there. X scouting needs Anthropic. `ant auth login` or `ANTHROPIC_API_KEY` work too. For segment screening, add an OpenAI-compatible endpoint that accepts video (Settings → Learn → Segment screening); without one, videos are analysed whole. Settings opens with a row of tiles showing what works now; a crossed-out tile takes you to what it needs, and every setting takes effect as you change it.
3. Updates: the app checks for a new version a little after it starts and then every few hours, shows what changed, and downloads and installs it when you agree (restart now or when you quit; on macOS it puts the old version back if the new one does not start) (Settings → Updates: channel, automatic checks, check now; **Check for Updates…** in the app menu on macOS).
4. Optional: yt-dlp for YouTube and Bilibili links (`brew install yt-dlp` on macOS, `winget install yt-dlp` on Windows). ffmpeg is fetched automatically the first time it is needed (about 30 MB), unless one is already installed.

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
- Cutting your own footage sends short stretches of sound and a few frames per clip to the listening and vision models, only to transcribe and describe them; the footage itself is never sent to video generation.
- The agent connection is off until you turn it on, listens only on this computer, needs a token and refuses web pages; paid generation always asks you first.
- Conversation traces are off by default and never leave your computer unless you export them. The app sends no analytics of its own.

Details: [docs/SECURITY.md](docs/SECURITY.md).

## More

[Architecture](docs/ARCHITECTURE.md) · [Updates](docs/UPDATES.md) · [Shared skill libraries](docs/SHARED_LIBRARY.md) · [Contributing](CONTRIBUTING.md) · [Notice and credits](NOTICE.md)

MIT licensed. Not affiliated with Anthropic, X, or any model provider.
