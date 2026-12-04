# SkillsLab Studio

**A Mac app that learns AI-video craft from the open web.** Claude searches X in a browser window you can watch, saves posts worth studying, downloads each video, cuts it into shots, reverse-engineers it into a template card — and when you are happy with the result, distills your approved cards into an installable Claude skill.

中文说明见 [README.zh-CN.md](README.zh-CN.md)。

```
  brief ──▶ 01 Scout ──▶ 02 Candidate ──▶ 03 Template card ──▶ your review ──▶ 04 Skill
            (Claude in     (download,       (shot list, techniques,   ★ ratings    (SKILL.md +
             your browser)  shots, frames)   prompts, plan)           and notes     templates)
```

| | |
|---|---|
| ![Scout](docs/img/scout.png) **01 Scout** — a brief, a browser you can watch, a running log | ![Candidate](docs/img/candidate.png) **02 Candidate** — the video, its shots, your review |
| ![Template card](docs/img/card.png) **03 Template card** — hook, beats, transferable techniques | ![Shot table](docs/img/shots-table.png) …and a shot-by-shot table with reconstruction prompts |
| ![Skill](docs/img/skill.png) **04 Skill** — distilled, versioned, installable | ![Library](docs/img/library.png) **Library** — 27 skills that ship with the app |

## What it does

**01 · Scout.** Write a brief ("one-take camera moves with Seedance 2.5", "transitions for AI product ads"). Claude drives a real browser through Anthropic's [browser use toolset](https://platform.claude.com/docs/en/agents-and-tools/tool-use/browser-use-tool): it searches X, reads threads, and calls `save_candidate` on posts that show or explain a technique. You watch it work and can take over the window at any time.

**02 · Candidates.** Each saved post (or any link or local file you add yourself) is downloaded, measured with ffmpeg, cut into shots, and sampled into keyframes.

**03 · Reverse engineering.** The keyframes, the shot timing and the author's own words go to Claude, which returns a **template card**: hook, beats, a shot-by-shot table (size, angle, camera move, lighting, transition, a reconstruction prompt), the transferable techniques with the shots that evidence them, a guess at the tools, a reproduction plan — and what it could not tell. You rate it, write notes, and press *Revise with my notes* until it is right.

**04 · Distillation.** Pick the cards you approved; Claude merges them into one skill: `SKILL.md`, prompt templates, a QA checklist, pitfalls, and a `references/sources.md` crediting the original creators. Install it into `~/.claude/skills` for Claude Code, or export a zip.

**Library.** The app ships with the skills distilled from the SkillsLab research workspace: seven craft dimensions (composition, camera, lighting, material, motion, timing, transitions), genre workflows (travel vlog, music video, 13 genre drafts), two template engines (short-form restyle, narrative film), a skill advisor, and a 149-rule director playbook. Install any of them, or copy one into *My skills* and re-distill it with your own findings.

## Install

**From a release.** Download the `.dmg` for your chip from [Releases](../../releases). The build is not notarised, so the first launch needs one command:

```sh
xattr -dr com.apple.quarantine "/Applications/SkillsLab Studio.app"
```

**From source** (any platform; the scout and the pipeline work on Linux and Windows too):

```sh
git clone https://github.com/jjjzzzjjj/skillslab-studio.git
cd skillslab-studio
npm install
npm start
```

**Also install:**

```sh
brew install ffmpeg     # required: shot detection and keyframes
brew install yt-dlp     # optional: YouTube, Bilibili and other sites
```

A copy of ffmpeg ships with the app as a fallback; `yt-dlp` is only needed for sites other than X.

## Set up

1. Open **Settings**, paste an Anthropic API key (stored in the macOS keychain through `safeStorage`, never in a file in plain text), and press *Test connection*. `ANTHROPIC_API_KEY` and a custom gateway (`baseURL` + `Authorization: Bearer`) also work.
2. Open **X Scout → Open scout browser** and log in to X once. The session persists in the app's own browser profile; the app never sees or stores your password.
3. Write a brief and press *Start scouting*.

Cost, roughly, at Claude Opus 5.5 list prices: a scouting run of 20–40 turns is a few cents to about $1 (screenshots dominate); one reverse-engineering pass with 24 keyframes is about $0.10–0.30; a distillation about $0.10. Use Settings → effort to trade quality for cost, and prefer `read_page` over screenshots by saying so in the brief.

## What the scout may and may not do

The scout is **read-only research**. It is not an automation bot and it will not act on your account.

- Allowlist: `x.com`, `twitter.com`, `t.co`, `twimg.com`. Other sites (YouTube, Bilibili, GitHub, …) are opt-in in Settings. Anything else, and every non-`http(s)` scheme, private IP or `localhost` address, is refused in the navigation handler and in the window-open handler.
- Every click that would like, repost, reply, follow, bookmark, block, delete or post, and every keystroke into a compose box, is intercepted before it runs and shown to you as a dialog. Deny is the default button; a denial is reported back to Claude as an error.
- Downloads initiated by pages are blocked; the app downloads only the video of a candidate you saved.
- `javascript_exec`, `file_upload`, `read_console` and `read_network` are not implemented at all.
- Page content is untrusted input. Tab titles and URLs are sanitised before they reach the model, page reads come from the rendered accessibility tree rather than raw HTML, and the system prompt tells Claude to ignore instructions found in posts. Anthropic's prompt-injection classifiers also run on browser results.

Your videos, frames, cards and skills stay on your Mac. What leaves it: your prompts, keyframes and page text go to the Anthropic API (or the gateway you configure); the scout's requests go to X as your logged-in browser.

## Using what it makes

A distilled skill is a normal [Agent Skill](https://code.claude.com/docs/en/skills). After *Install into Claude Code*, start a session and ask for the thing the skill is about — Claude loads it when the description matches. The folder is yours to edit; `provenance.json` records which references it came from, your ratings, and the model that wrote it.

Skills contain documents and data only. The app never writes executable scripts generated from web material into a skill folder; if you want one, add it yourself after reading it.

## Credit and copyright

The app helps you **learn from** other people's work; it does not republish it. Videos are downloaded for local analysis and never re-uploaded. A distilled skill carries technique descriptions, your own generalised prompt templates and a credits file with the creators' handles and post URLs — not their media, and not their prompt text copied verbatim. Respect each platform's terms and each creator's rights; if someone asks you not to study their work this way, delete the candidate.

The bundled library was built from the SkillsLab research workspace with `scripts/build-catalog.mjs`, which strips third-party prompt text, work titles, creator handles and source URLs before anything is published here. See [NOTICE.md](NOTICE.md).

## Docs

- [docs/SHARED_LIBRARY.md](docs/SHARED_LIBRARY.md) — publish a skill library for your team (Aliyun OSS, a CDN, or any HTTPS host)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — how the pieces fit, and where to change things
- [docs/SECURITY.md](docs/SECURITY.md) — threat model, the gates, what to check in a review
- [CONTRIBUTING.md](CONTRIBUTING.md) — tests, the self test, adding a library skill

MIT licensed. Not affiliated with Anthropic, X, or any model provider.
