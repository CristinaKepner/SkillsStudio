# Run Remotion shots

Codex CLI writes each project's animation code on the machine running SkillsLab. A separate local process renders it with Remotion and a temporary browser profile. Install this developer runtime separately from the desktop app.

## Install the author and renderer

Install Chrome, Edge or Chromium. From the repository root, install the pinned CLI and the renderer on the machine where you run SkillsLab:

```sh
npm run motion:install
```

Run the install on each target platform with Node matching the app architecture (x64 or arm64). The CLI supports Windows, macOS and Linux on both architectures. The pinned Remotion renderer only includes an x64 compositor for Windows. After installing the main app dependencies, use `npm run motion:check` to test the CLI against a local fixture.

The default desktop builds still ship without this runtime. Packagers can stage the installed tree under `process.resourcesPath/runtime/remotion` outside `app.asar` before signing. To use an external runtime, set `SKILLSSTUDIO_MOTION_RUNTIME` to the absolute path of the installed `runtime/remotion` directory before launching SkillsLab. If the browser is not in a standard location, set `SKILLSSTUDIO_MOTION_BROWSER` to its executable path.

The CLI lives under `runtime/remotion/author/node_modules`, separate from the app dependencies. SkillsLab does not search your global PATH for Codex. To use a separate installation, set `SKILLSSTUDIO_CODEX_BIN` to the absolute path of its native executable, not a shell wrapper. You also need FFmpeg and tar. Windows uses the system tar.exe.

The planner checks for the local CLI, renderer dependencies and browser. Set `SKILLSSTUDIO_MOTION=0` to disable animation. Setting it to `1` overrides the planner check for development. It does not install missing dependencies.

## Choose the model API

SkillsLab chooses the first configured source in this order:

1. A private file named by `SKILLSSTUDIO_MOTION_ENV_FILE`.
2. The provider, API key, model, URL and authentication mode under **Settings → Models & accounts**. A gateway can use the generation endpoint when the model URL is empty.
3. The repository's Git-ignored `.env` file.
4. Environment variables inherited by SkillsLab.

The animation author never combines a key from one source with a URL from another. If you use an external MCP director without an app API key, you can keep the existing private animation configuration:

```dotenv
ANTHROPIC_BASE_URL=https://gateway.example.com
ANTHROPIC_AUTH_TOKEN=replace-with-your-token
ANTHROPIC_MODEL=your-gateway-model-id
```

Use `ANTHROPIC_API_KEY` for x-api-key authentication. For a native Responses endpoint, use `OPENAI_BASE_URL` (including the API prefix such as `/v1`), `OPENAI_API_KEY` and `OPENAI_MODEL`. Use one provider per file. Local endpoints keep their host address.

The app opens a temporary loopback endpoint for each Codex invocation. It translates Codex requests for Anthropic Messages, Chat Completions and Gemini's OpenAI-compatible interface, or forwards native Responses requests. Only the app sends the provider key upstream. Codex gets a temporary token that its shell commands do not inherit. The model must support tool calls. Animation uses the configured API account, not your personal Codex login or your external director's subscription.

## Project state

Each project stores its own files in `<workspace>/lab/<id>/remotion/`:

- `work/shots/<motionId>/Scene.tsx` holds the scene. `work/shared/` holds reusable components.
- `codex-home/` contains the CLI history and selected animation skills. `thread` identifies the session to resume.
- `tmp/` holds temporary files.

Codex runs with the workspace-write sandbox and no interactive approvals. This limits writes but does not provide a separate operating system. Use only trusted skills. Add the bundled 科普示意动画 or use `target-agent: remotion` in an imported skill's frontmatter. SkillsLab refreshes the selected skills before each turn. Removing a skill does not erase earlier messages.

A fork starts a new workspace. Each accepted clip keeps its exact `source.tar` alongside `clip.mp4`. The renderer stages only the current shot and shared files in a temporary directory. Scenes can import React, React DOM, Remotion and relative files from the snapshot. Use trusted code and skills. The local renderer is not a system sandbox.

## Direct a Remotion shot over MCP

Keep SkillsLab open and enable the local agent connection in **Settings → Models & accounts**. Use the following tools from your MCP client. The external agent writes the plan. The animation agent uses the API configuration above.

1. Call `skillslab_overview`. Check `remotion.runtime`, `remotion.codexInstalled`, `remotion.rendererInstalled` and `remotion.authorConfigured`. For detection failures, read `remotion.codexError` or `remotion.rendererError`. These checks do not send a request to the provider.
2. Call `lab_create` with `{"brief":"Show the Moon orbiting Earth"}`. Use the returned project `id` below.
3. Optionally call `skills_search` with `{"target":"remotion"}`. To use the bundled animation skill, call `lab_add_skill` with `{"id":"<id>","skill":"remotion-explainer"}`.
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

5. Call `lab_check` to see `cost.motionShots`. Call `lab_generate` with `{"id":"<id>","what":"clips","shots":[1]}`. Approve the request in SkillsLab. The media estimate excludes animation API charges.
6. Poll `lab_status` until the job stops. When the clip is `done`, call `lab_look` with `{"id":"<id>","n":1,"clip_at":2}`. Omit `clip_at` for the middle frame. If the clip is `stale`, render it again.
7. Call `lab_generate` with `{"id":"<id>","what":"edit"}` to cut the film.

For mixed plans, use `executor: "video"` for ordinary video shots. Set `director.forbidVideoModel` to `true` to route all generated shots to Remotion and disable generated music. Existing footage takes priority. If the local runtime is unavailable, MCP rejects requests for animation instead of substituting video.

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
