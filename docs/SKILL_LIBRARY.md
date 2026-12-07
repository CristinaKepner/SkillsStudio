# Skill library pipeline and the Lab

Written for a maintainer who rebuilds the bundled library or changes the Lab.

## What the library is

Every entry in `resources/catalog.json` is an installable skill that helps an agent plan or generate video. Entries carry:

| Field | Source |
|---|---|
| `pack` | where it came from: `references` (one reverse-engineered video), `distilled` (a cluster of cards), `oss` (rewritten open-source technique), `director`, `craft`, `genre`, `templates`, … |
| `title`, `blurb`, `labels`, `level` | `scripts/library/classify.mjs` |
| `preview.image`, `preview.video`, `preview.ratio` | `scripts/library/previews.mjs`, copied as `resources/previews/<id>.{jpg,mp4}` |

`labels` use the fixed vocabulary in `src/main/lab/taxonomy.mjs` (re-exported for the scripts by `scripts/library/taxonomy.mjs`; the app also uses it to file the user's own skills): `use` (广告, 短剧, MV, …), `craft` (运镜, 光效, 转场, 声音, …), `look`, `pipe` (文生视频, 首尾帧, 多参考, …) and `stage`. `stage` names the Lab station a skill serves (director, shots, camera, lighting, sound, generate, edit); the Lab's planner and agent use it to offer skills per station. The library page builds its facet filters from the same vocabulary.

## Pipeline

All large files live in the library workspace, `SSLAB_LIBRARY_DIR` (default: a `skillslab_library` folder next to this checkout). Every stage is resumable and skips work already on disk.

```
sources ──ingest──▶ sources/*.jsonl ──batch-reverse──▶ runs/<id>/card.json ──distill-clusters──▶ distilled/<skill>/
open-source repos ──oss-extract──▶ oss/<skill>/
                         build-catalog ──▶ resources/ ──classify──▶ labels/labels.json ──previews──▶ previews/<id>/ ──build-catalog──▶ resources/
```

| Stage | Command | Output |
|---|---|---|
| 1 ingest | `node scripts/library/ingest.mjs --download` | `sources/<source>.jsonl` (ranked candidates per source) and `sources/reverse-manifest.jsonl` (not yet reversed, sources interleaved). Sources: Higgsfield presets (by views), Higgsfield films (by generations), LibTV competition entries (by in-event like percentile), AtlasCloud Seedance examples, a deterministic sample of YouMind Seedance videos. |
| 2a reverse | `node scripts/batch-reverse.mjs --manifest … --out $SSLAB_LIBRARY_DIR/runs --model …` | analysis, keyframes, `card.json`, `SKILL.draft.md` per video. Long films are screened first (`SKILLSLAB_SCREEN_*`). |
| 2b open source | `node scripts/library/oss-extract.mjs` | one skill per technique from MIT / CC BY 4.0 repos, rewritten in our words, with repo and license in each SKILL.md; `skills/oss/THIRD_PARTY.md` lists them. |
| 3 distil | `node scripts/library/distill-clusters.mjs` | the model clusters all cards by transferable technique (≥ 4 cards each) and the app's distiller writes one skill per cluster. |
| 4 classify | `node scripts/library/classify.mjs` | titles, blurbs and labels for entries without them. |
| 5 previews | `node scripts/library/previews.mjs` | a spec per entry (what a 5-second demo of the technique should show), a still, and for motion packs a Seedance clip with native sound, compressed to H.264 540p. |
| build | `SSLAB_HF_DIR=… node scripts/build-catalog.mjs` | `resources/skills`, `resources/previews`, `resources/catalog.json` (schema `sslab.catalog/2`). |

Run build-catalog before classify and previews (they read the catalog), and once more at the end.

Gateway: set `SSLAB_MOSS_BASE` to the gateway's `/v1` address (MossHub here). Keys: the scripts read gateway keys from files named in `SSLAB_MOSS_KEY_FILES` (comma separated, kept outside the repository). Each call goes to a key whose `/models` lists the model; a key that answers 402 is skipped for the rest of the run. Every request carries `X-MossHub-Session-Id: sslab-library-<stage>` so cost per stage shows in the MossHub console. Batch reverse uses `SKILLSLAB_BASE_URL` / `SKILLSLAB_API_KEY_FILE` like before, plus `SKILLSLAB_PROVIDER` (`openai` or `gemini` for models a gateway does not serve on `/messages`, e.g. `gemini-3.1-pro-preview` on MossHub: set `SKILLSLAB_BASE_URL=<gateway>/v1`) and `--max-tokens` (a card needs about 12k output tokens; 16000 is enough).

MossHub reserves balance for `max_tokens` up front: a key with a small balance answers `402 … cannot cover this request's reservation` to large requests while still serving small ones. Lower `--max-tokens` and concurrency, or split the manifest across keys, instead of retrying.

Third-party material: no source media, creator names, handles or verbatim prompts are copied into `resources/`; reverse cards and previews are our own analysis and our own generations.

## The Lab

`src/main/lab/` holds the Lab; the renderer is `src/renderer/lab.js`.

| File | Role |
|---|---|
| `store.mjs` | projects at `<workspace>/lab/<id>/project.json`; media paths are workspace-relative so a fork (`parent`, `root`, `version`) reuses its parent's files until it regenerates them |
| `schema.mjs` | the plan (director → shots with camera, lighting, dialogue, SFX, music cue, transition) and the agent reply |
| `plan.mjs` | one call drafts the whole plan from the brief, the requirement ledger and the recipe (each item with the role it lends: 结构, 运镜, 光效, 声音, 风格, …); a station can be re-planned alone |
| `agent.mjs` | one turn of the director agent: classifies the user's message (refine, constraint, local change, change of direction, …), updates the ledger, applies free planning edits, and proposes paid generation as buttons with a size estimate |
| `produce.mjs` | reference images → keyframes → clips (Seedance 2.5, first frame = keyframe, `generate_audio` for dialogue and SFX, no music) → BGM (music-only Seedance clips, crossfaded) → ffmpeg edit (normalise, trim, cut/dissolve, BGM ducked under the clips' sound, loudness −16 LUFS) |
| `recommend.mjs` | per station: one observation about the plan (`insights`) and library skills ranked for that station (`recommend`), each with a reason; no model call |
| `mine.mjs` | My skills: import (folder, SKILL.md, zip), offline keyword labels, model labels (`sslab-labels.json` next to the skill; `by: user` pins them), catalog entries with `path: "mine:<name>"` |
| `persona.mjs` | 我的导演, the personal agent: signals → observations → memory (taste, lessons, go-to skills) in `<workspace>/agent/persona.json` |
| `ipc.mjs` | the `lab:*` and `persona:*` calls; streams `trace` events (one per step of a turn) that the drawer shows and the agent's message keeps |

Stations and invalidation: re-planning a station marks the ones after it stale and drops the generated media they make obsolete (a camera change remakes keyframes and clips; a sound change remakes clips and BGM; editing one shot remakes only that shot).

Providers: `settings.provider` is `gateway` (an OpenAI-compatible gateway such as MossHub), `anthropic`, `openai` or `gemini`. `llm.mjs` translates Anthropic-shaped requests for the last three, so reverse engineering, distilling and the Lab work with any of them; the X scout needs Anthropic. Generation always goes through `settings.mediaBaseURL` with the media keys (or the main key when the provider is `gateway`, whose chat calls also go to that address).

## My director (personal agent)

Signals come only from the Lab: ledger items the user puts in force, answers to the agent's questions, skills added to a recipe, clip QA issues, refused first frames, finished films. A signal is first an observation. It becomes memory when it shows up in a second experiment (evidence counts experiments, not mentions), or when reflection keeps it. Reflection runs every 8 turns and after a film: the chat model rewrites taste (≤ 12) and lessons (≤ 8) from the observations, merging and generalising, and drops one-off details. Weight halves every 30 days without a new sighting. Forgotten items are remembered as forgotten and never relearned. The digest (taste, lessons, go-to skills) goes into the agent's and the planner's prompts, marked as overridable by the current brief, and recommendations rank go-to skills and taste matches higher.

## What the installers carry, and what comes from OSS

The installers stay under 100 MB, so some of the library lives on OSS and is fetched on demand
and cached in the app's data folder:

| Kept in the installer | On OSS (`scripts/publish-previews.mjs`) |
|---|---|
| `catalog.json`, every skill's text | `previews/` full stills and clips, `thumbs/` 400 px WebP thumbnails |
| template-engine skills' SKILL.md and examples | `skills-data/<name>.zip`: their `templates/` cards, fetched on install or copy |

After rebuilding the library, publish with `node scripts/publish-previews.mjs --presign` (the bucket
is private; this writes a manifest of presigned links). The repository variable `SSLAB_PREVIEW_URL`
holds the manifest's presigned URL and is written into `resources/defaults.json` at build time;
re-running the script keeps that URL valid because the manifest key does not change. ffmpeg is not
packaged either: the app downloads the static build the first time it needs one.
