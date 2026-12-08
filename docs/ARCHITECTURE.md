# Architecture

Written for a developer about to change the code.

Electron, no build step and no framework: `src/main` is ES modules loaded straight by the main process, `src/renderer` is plain DOM, `src/preload/preload.cjs` is the only bridge. Everything the app makes is JSON and Markdown under the workspace folder, so a user can read, diff, back up or delete any of it by hand.

## Processes

| Where | What runs there |
|---|---|
| Main (`src/main/main.mjs`) | Settings, store, the scout browser, every Claude call, ffmpeg, all file I/O. Registers one IPC handler per named call and the `sslab://` protocol for workspace media. |
| Scout window (`src/main/scout/driver.mjs`) | A separate `BaseWindow` holding one `WebContentsView` per tab, sandboxed, context-isolated, in the `persist:scout` partition. Driven over CDP. |
| Renderer (`src/renderer/app.js`) | UI only. Sandboxed, no Node, CSP without `unsafe-inline`. It can call just the names listed in the preload. |

## Two modes

The renderer starts in **simple mode**: `renderHome()` is one textarea and a list of result cards. Everything goes through one IPC call, `app:start`: a URL becomes a candidate (download → analyse → reverse), a dropped file is imported (`webUtils.getPathForFile` in the preload), and any other text starts the X scout with at most three candidates. A result card shows the card's one-line summary and three technique names; **Make the skill** calls `skill:fromCandidate`, which approves the candidate and distils a skill from that single card; **Not quite** re-runs `reverse` with the user's sentence as feedback.

**Developer mode** (`settings.devMode`) brings back the rail and the full pages: scout log, candidates with the shot track and template card, multi-card distillation, library, all settings. Pages other than home and settings redirect to home while it is off.

## The pipeline

```
scout/agent.mjs ── browser_toolset_20260801 ──▶ scout/driver.mjs ──▶ scout/pagescript.mjs (isolated world)
       │ save_candidate
       ▼
   store.mjs ──▶ media/fetch.mjs ──▶ media/analyze.mjs ──▶ reverse/reverse.mjs ──▶ distill/distill.mjs
                 (X variants,        (shots, keyframes,     (card JSON +            (SKILL.md folder,
                  yt-dlp, HLS)        loudness)              SKILL.md draft)         zip, install)
```

**`scout/agent.mjs`** is the agent loop. It is append-only: assistant content (thinking blocks included) goes back unchanged, tool results are appended, nothing earlier is edited — that is what preserved thinking requires. A turn's browser calls run in order and stop at the first failure; the rest are answered with the exact text the toolset requires. Two custom tools sit beside the toolset: `save_candidate` and `ask_user`.

**`scout/driver.mjs`** implements 27 members. Coordinates are viewport pixels in a fixed 1280×800 window, so screenshots need no scaling; they are returned as JPEG and stay under the image limits. `browser_state` is rebuilt after every call and sent only when it changed. `resolveXVideo()` opens a post in a hidden view of the same logged-in session and reads the MP4 variants out of X's own GraphQL responses over CDP — that is how a video is downloaded without an API key or a scraper.

**`scout/pagescript.mjs`** is one function, stringified and run in isolated world 1999 with JSON arguments (never string interpolation). It owns the `ref_N` map: a reference is assigned once per element and never renumbered, so references the model holds stay valid until the element leaves the DOM. It also builds the accessibility-tree text, `find`, `get_page_text`, and the structured X post reader.

**`media/analyze.mjs`** uses ffmpeg only, no ffprobe: `showinfo` + `select='gt(scene,T)'` for cuts, `volumedetect`/`silencedetect` for loudness, one `-ss` seek per keyframe, four at a time. Shots shorter than 0.45 s fold into the previous one; a very busy edit is re-detected at a stricter threshold.

**`reverse/`** holds the strict JSON schemas and the prompt. `renderSkillDraft()` turns a card into Markdown deterministically — no second model call.

**`distill/`** merges approved cards into a skill folder, bumps `provenance.json`, writes `references/sources.md`, and can zip (its own deflate writer) or install the folder.

**`llm.mjs`** wraps the SDK. Requests go through `net.fetch`, so the system proxy applies. Optional features — server-side fallbacks, `thinking.display: updates`, top-level cache control, effort, structured outputs — are stripped one at a time when a gateway answers 400, and the removal is remembered per base URL for the session; structured output falls back to a schema in the system prompt plus JSON parsing. That is why the app works against the Anthropic API and against a company gateway that implements less of it.

**`update/`** keeps the app up to date: `feed.mjs` verifies the Ed25519-signed feed and decides what to offer, `download.mjs` fetches a file and checks its size and sha256, `install.mjs` runs the Windows installer silently or swaps the macOS bundle through a script that can roll back, and `updater.mjs` ties them together (schedule, dialogs, install on quit, `update:*` IPC). Everything except `updater.mjs` runs under `node --test`. Releases write the feeds with `scripts/release-feed.mjs`; see [UPDATES.md](UPDATES.md).

## Adding things

- **A browser member**: implement it in `ScoutBrowser.run()`; the toolset already advertises it. Return the exact block shape its row in the [member table](https://platform.claude.com/docs/en/agents-and-tools/tool-use/browser-use-tool#member-tools) requires.
- **A card or skill field**: extend the schema in `reverse/schema.mjs` (every object must stay `additionalProperties: false` with all keys required), then render it in `renderSkillDraft()` and in `renderCard()` in the renderer.
- **A library skill**: add a source folder to `SOURCES` in `scripts/build-catalog.mjs` and re-run `npm run build:catalog`. The script drops third-party prompts, titles, handles and URLs; read its `DROP_KEYS` and `cleanMarkdown` before trusting it with a new shape of data.
- **A site other than X**: add the host to `OPTIONAL_HOSTS` in `scout/policy.mjs` (it still needs the user's tick in Settings), and teach `media/fetch.mjs` how to get its video if `yt-dlp` cannot.

## Tests

`npm test` covers the pure logic: URL policy, the risky-action gate, CDP key mapping, probe and shot maths, HLS variant choice, skill rendering, path safety, the zip writer, and that both schemas are strict.

`tests/electron-selftest.mjs` runs inside the real app (`SKILLSLAB_SELFTEST=$PWD/tests/electron-selftest.mjs npm start`, phases in `SELFTEST_PHASES`): `driver` drives a fixture page that imitates X and asserts that a like is gated and refused; `live` drives real x.com; `ui` screenshots every page; `media` analyses a local video; `home` types a link into the home screen, waits for the result card, presses **Make the skill** and checks a skill comes out; `addvideo` and `readme` produce the README screenshots; `llm` runs a real reverse-engineering and distillation; `scout` runs a real scouting session. The LLM phases cost money.
