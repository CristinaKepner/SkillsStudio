# Run Code2Anything for animation and sound

For the design history, production issues, and verification results, see the [Code2Anything iteration log (Chinese)](../../docs/design/code2anything-iterations.md).

Code2Anything shares the [private Codex CLI](../codex/README.md) with the Director but uses a separate project session for scenes and scores. A local Remotion process renders animation in a temporary browser profile. The audio worker mixes music and effects.

## Install the renderer

Install Chrome, Edge or Chromium. You also need FFmpeg and tar. Windows uses the system tar.exe. The pinned Windows renderer requires x64.

The desktop app installs the CLI automatically on launch. Install the renderer on the target machine from the repository root:

```sh
npm ci --prefix runtime/remotion --include=optional --ignore-scripts
```

Set `SKILLSSTUDIO_MOTION_RUNTIME` to the absolute path of the installed `runtime/remotion` directory before launching the desktop app. This setting only locates the renderer. If needed, set `SKILLSSTUDIO_MOTION_BROWSER` to the browser executable.

For source development, `npm run motion:install` installs both the shared CLI and renderer. Run `npm run motion:check` after installing the main app dependencies to test the animation agent with a local fixture.

The planner checks whether the CLI is installed or downloadable and whether the renderer and browser are available. Set `SKILLSSTUDIO_MOTION=0` to disable animation. Setting it to `1` overrides the planner check for development. It does not install missing dependencies.

## Score a finished cut

1. Install Python 3.12, [uv](https://docs.astral.sh/uv/), and FFmpeg 5.1 or later with `libx264` and `drawtext`. On Linux, install the PortAudio headers for PyAudio.
2. From the repository root, create the audio environment. On macOS and Linux, replace `Scripts/python.exe` with `bin/python`.

   ```sh
   uv venv --python 3.12 runtime/remotion/audio/.venv
   uv pip install --python runtime/remotion/audio/.venv/Scripts/python.exe -r runtime/remotion/audio/requirements.txt
   ```

   The first confirmed Code2Anything scoring job downloads the two missing packs before the author starts. The transfer is about 54 MB for both packs. All projects share the verified files. Starting the app, making a film in the original mode, and re-cutting do not download audio packs. If a download fails, retry the job. A file that differs from the pinned version stays untouched. Move it out of the way before retrying.

   - [GeneralUser GS 2.0.3](https://github.com/mrbumpy409/GeneralUser-GS) supplies instruments and drums through TinySoundFont. The installer verifies the SF2 and saves its [license](https://github.com/mrbumpy409/GeneralUser-GS/blob/684543d5e5efaef08d02be50dcda8d552478fa60/documentation/LICENSE.txt) alongside it. The license allows commercial music production but notes uncertainty about some sample origins. Use `--pack generaluser` for this bank alone.
   - [Editin's 57 CC0 effects](https://github.com/editin-labs/free-sound-effects-for-video/blob/c44b4dd66517521f74b8b5ebb508db2a459239f4/LICENSE) cover UI and transitions. Use `--pack editin` for this pack alone. Search for `ui`, `transition`, `界面`, or `转场`. Example clip IDs are `editin/clicks/menu-select` and `editin/whooshes/swipe-clean`.

   For offline setup on another machine, run `runtime/remotion/audio/.venv/Scripts/python.exe -I runtime/remotion/audio/install_packs.py --library <absolute-directory>` while online. Set `SKILLSSTUDIO_AUDIO_LIBRARY` to the same directory in the app. Add `--extras` for [VSCO Community Edition](https://github.com/sgossner/VSCO-2-CE), [Kenney interface sounds](https://github.com/Calinou/kenney-interface-sounds), [Kenney audio](https://github.com/ismetcabbar9-oss/kenney-audio-assets), and [Foley](https://github.com/constructive-io/media-engine-library-foley) under CC0. Use `--starter` instead for the same extras with fewer VSCO keys. For Voxengo's modeled spaces, read the [IMreverbs terms](https://www.voxengo.com/impulses/) and add `--voxengo`. Do not redistribute the downloaded library with the app.
3. In **Settings > Pictures & sound > Music backend**, choose the video model or Code2Anything. Leaving the setting unchanged honors the existing project selection. New projects otherwise use the video model.
4. Describe the film to the Director. The Director writes `director.music` and each shot's `music_cue`. Use **Make film** and confirm the charges. No separate soundtrack prompt or scoring action is required. Code2Anything scores the finished cut using the same project thread. It skips the old separate BGM, but cannot remove music embedded in clip audio.
5. Ask the Director for changes in the same chat. Music-only changes keep the existing clips. **Re-cut** is a local edit only and does not call the composer. Over MCP, use `lab_generate` with `what: "all"` to make the film using the selected backend.

The worker measures audio on the actual shot spans. It uses the median loudness of audible dialogue shots as a reference, not a separate speech stem. The default music target is 12 LU below this reference during dialogue and 6 LU below it elsewhere. The mixer preserves relative instrument levels and does not boost effects. With no usable dialogue reference the mixer skips this calibration. `levels.json` contains the input measurements. `report.json` includes the music trim and measurements after AAC encoding.

Each run stores `score.json`, `cues.json`, `library.json`, `mix.wav`, `preview.mp4`, `report.json`, and `film.mp4` under `lab/<id>/soundtrack/<run>/`. To rerender a local edit, use the audio environment's Python with `-I runtime/remotion/audio/worker.py render <run-directory> <original-cut.mp4>`. This overwrites that run's mix and videos. The worker reads JSON, never executable code from the author. The limit is five minutes, 24 tracks, and 1,800 track-seconds. Frame timestamps are relative to the first decoded frame. The cut and spectral warnings are estimates, not required hits.

### Add sounds and optional services

Set these environment variables before starting the app. The Codex shell does not receive service credentials.

- `SKILLSSTUDIO_AUDIO_PYTHON` selects a Python executable. `SKILLSSTUDIO_AUDIO_LIBRARY` selects a trusted library directory. Use absolute paths. By default the app reuses an existing `runtime/remotion/audio/library` or stores new packs in `audio-library` under Electron's user data directory. For manual rerenders, pass `--library` with the same path.
- Set `SKILLSSTUDIO_AUDIO_DOWNLOAD=0` to use only installed sounds and skip the default pack checks and downloads. This does not disable model calls.
- Put mono or stereo one-shots under `sfx/`, WAV impulse responses under `ir/`, and MIDI files under `midi/`. Put SF2 banks or `<instrument>/<MIDI-note>.wav` multisamples under `instruments/`. SF3 needs `fluidsynth` on PATH. SFZ needs `sfizz_render`. Only use trusted local banks. No sample downloads occur in the author turn.
- Set `SKILLSSTUDIO_AUDIO_OCR` to installed Tesseract languages such as `chi_sim+eng` for text changes. This can be slow. For reference analysis, add a video ingredient. The first sound reference takes priority. `SKILLSSTUDIO_DEMUCS` selects the Demucs executable. Install its `htdemucs` weights first. Demucs yields vocals, drums, bass, and other. It cannot reliably isolate effects from music.
- To allow one paid three-second effect request per job, set `SKILLSSTUDIO_ALLOW_SFX=1` and `ELEVENLABS_API_KEY`. This sends the authored effect description to ElevenLabs.
- To send the **preview including original audio** for review, set `SKILLSSTUDIO_AUDIO_REVIEW_URL` to a compatible HTTPS API base, `SKILLSSTUDIO_AUDIO_REVIEW_MODEL` to a model that accepts inline MP4 with audio, and `SKILLSSTUDIO_AUDIO_REVIEW_KEY` to its key. The endpoint must accept `data:video/mp4` in Chat Completions `image_url`. Previews over 24 MiB fail review. Without this configuration the author receives timing, shot descriptions, and acoustic data only. Local analysis does not count as a listening review.

Run `node --test tests/soundtrack.test.mjs` and `runtime/remotion/audio/.venv/Scripts/python.exe -I -m unittest discover -s tests -p 'soundtrack_*.py'` to check the pipeline without paid API calls.

## Choose the model API

With the app's main API key, set **Settings > Models & accounts > Code2Anything model** to a model ID that supports tool calls. Leave it blank to follow the Director. This changes the model for both animation and scoring without changing the account or endpoint. A private configuration file supplies its own model.

SkillsLab chooses the first configured source in this order:

1. A private file named by `SKILLSSTUDIO_MOTION_ENV_FILE`.
2. The provider, API key, model, URL and authentication mode under **Settings → Models & accounts**. A gateway can use the generation endpoint when the model URL is empty.
3. The repository's Git-ignored `.env` file.
4. Environment variables inherited by SkillsLab.

Code2Anything never combines a key from one source with a URL from another. If you use an external MCP director without an app API key, you can keep the existing private Code2Anything configuration:

```dotenv
ANTHROPIC_BASE_URL=https://gateway.example.com
ANTHROPIC_AUTH_TOKEN=replace-with-your-token
ANTHROPIC_MODEL=your-gateway-model-id
```

Use `ANTHROPIC_API_KEY` for x-api-key authentication. For a native Responses endpoint, use `OPENAI_BASE_URL` (including the API prefix such as `/v1`), `OPENAI_API_KEY` and `OPENAI_MODEL`. Use one provider per file. Local endpoints keep their host address.

The app opens a temporary loopback endpoint for each Codex invocation. It translates Codex requests for Anthropic Messages, Chat Completions and Gemini's OpenAI-compatible interface, or forwards native Responses requests. Only the app sends the provider key upstream. Codex gets a temporary token that its shell commands do not inherit. The model must support tool calls. Code2Anything uses the configured API account, not your personal Codex login or your external director's subscription.

## Project state

Each project stores its own files in `<workspace>/lab/<id>/remotion/`:

- `work/shots/<motionId>/Scene.tsx` holds the scene. `work/shared/` holds reusable components.
- `codex-home/` contains the CLI history and selected Code2Anything skills. `thread` identifies the session to resume.
- `tmp/` holds temporary files.

Codex runs with the workspace-write sandbox and no interactive approvals. This limits writes but does not provide a separate operating system. Use only trusted skills. Add the bundled 科普示意动画 or use `target-agent: code2anything` in an imported skill's frontmatter. Existing `target-agent: remotion` skills still work. The project folder and saved target remain `remotion` so existing sessions and recipes load unchanged. SkillsLab refreshes the selected skills before each turn. Removing a skill does not erase earlier messages.

A fork starts a new workspace. Each accepted clip keeps its exact `source.tar` alongside `clip.mp4`. The renderer stages only the current shot and shared files in a temporary directory. Scenes can import React, React DOM, Remotion and relative files from the snapshot. Use trusted code and skills. The local renderer is not a system sandbox.

## Inspect media without sending video through MCP

`lab_media` returns text JSON. Start with `{"id":"<id>","action":"list"}`. Use a returned ID such as `film`, `shot:1`, `base:1`, `ref:1`, or `footage:f1`. A request cannot supply a file path or FFmpeg arguments.

- `info` returns duration, dimensions, frame rate, and audio availability.
- `cuts` and `audio` analyze a local interval. For example, `{"id":"<id>","action":"cuts","media":"film","start":4,"seconds":3}` reports cut times in milliseconds from the start of the film.
- `cues` reads measured frame times, motion and available OCR text for a scored film. The full cue file stays on disk.
- `frame` and `sheet` save a JPEG on the machine running SkillsLab. `lab_look` also returns text with `localFile`, not an inline image block. A remote client cannot view a file merely by receiving its path.

Intervals default to 10 seconds and cannot exceed 30 seconds. List and event pages contain up to 12 items. Pass `next` as `offset` to continue. Code2Anything can choose the same operations through a local command during an animation or scoring turn. Its media index lasts only for that turn. No media query uploads a file. The optional preview review is a separate API call, not an MCP tool response.

## Direct a Remotion shot over MCP

Keep SkillsLab open and enable the local agent connection in **Settings → Models & accounts**. Use the following tools from your MCP client. The external agent writes the plan. Code2Anything uses the API configuration above.

1. Call `skillslab_overview`. Check `remotion.runtime`, `remotion.codexInstalled`, `remotion.rendererInstalled` and `remotion.authorConfigured`. When `codexDownloadable` is true, the app handles CLI setup even if `codexInstalled` is still false. For detection failures, read `remotion.codexError` or `remotion.rendererError`. These checks do not send a request to the provider.
2. Call `lab_create` with `{"brief":"Show the Moon orbiting Earth"}`. Use the returned project `id` below.
3. Optionally call `skills_search` with `{"target":"code2anything"}`. To use the bundled animation skill, call `lab_add_skill` with `{"id":"<id>","skill":"remotion-explainer"}`.
4. Call `lab_write_plan` with the example below. This replaces the plan and clears existing clips. To change only one generated shot, use `lab_update_shot` with `{"id":"<id>","n":1,"fields":{"executor":"remotion"}}` instead.

   ```json
   {
     "id": "<id>",
     "plan": {
       "director": { "title": "Lunar orbit" },
       "shots": [
         { "what": "Hold Earth in the center as the Moon traces one circular orbit.", "seconds": 5, "executor": "remotion" }
       ]
     }
   }
   ```

5. Call `lab_check` to see `cost.motionShots`. Call `lab_generate` with `{"id":"<id>","what":"clips","shots":[1]}`. Approve the request in SkillsLab. The media estimate excludes Code2Anything API charges.
6. Poll `lab_status` until the job stops. When the clip is `done`, call `lab_look` with `{"id":"<id>","n":1,"clip_at":2}`. Omit `clip_at` for the middle frame. If the clip is `stale`, render it again.
7. Call `lab_generate` with `{"id":"<id>","what":"edit"}` to cut the film.

For mixed plans, use `executor: "video"` for ordinary video shots. Set `director.forbidVideoModel` to `true` to route all generated shots to Remotion and disable video-model BGM. Code2Anything can still score the finished cut. Existing footage takes priority. If the local runtime is unavailable, MCP rejects requests for animation instead of substituting video.

## Add animation over an existing video

Open a shot in the Lab and choose **Add Remotion layer**. Enter the graphics, exact text, placement, start and end times, style and motion. Save the brief, then choose **Generate layer**. SkillsLab asks before starting. Use **Original** and **Composite** to compare results. **Remove layer** restores the original video without generating it again.

Over MCP, use `lab_update_shot` instead of replacing the plan:

```json
{
  "id": "<id>",
  "n": 1,
  "fields": {
    "overlay": {
      "brief": "Add a small title without covering the subject",
      "text": "A new perspective",
      "placement": "bottom-left",
      "start": 0.5,
      "end": 3,
      "style": "White type with a red accent",
      "animation": "Fade in, hold, fade out"
    }
  }
}
```

The end time must not exceed the shot length. Call `lab_generate` with `what: "clips"` and `shots: [1]`. If the base exists, only the foreground is generated. To inspect the composite, pass `clip_at` to `lab_look`. Set `overlay: null` with `lab_update_shot` to remove the layer. The `executor` still controls the base and does not need to change.

The local renderer outputs a transparent ProRes 4444 layer. The host enforces the frame window and FFmpeg composites it over the base while copying the original audio. Revisions always use the clean base, not the previous composite. A pending or failed layer blocks final export until it is generated or removed.

Keep photographic direction in `director.base_style` and animation direction in `director.motion_style` or the shot's overlay. They are separate from the legacy combined `style_anchor` field.

## Verify without spending model credits

```sh
node runtime/remotion/gateway-smoke.mjs
node runtime/remotion/smoke.mjs
node runtime/remotion/gateway-smoke.mjs --render
```

The first check runs real Codex commands against a local fixture. It checks session continuity, project isolation and skill loading. The second renders a test scene, checks its first and last frames and rejects an import outside the snapshot. The third checks that Codex can repair invalid TSX after the renderer rejects it.

Remotion is subject to the [Remotion License](https://www.remotion.dev/license), not the application's MIT license. Check eligibility before commercial use.
