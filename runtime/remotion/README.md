# Run Remotion shots

Remotion shots are a developer feature: installers do not include this runtime. The planner routes a shot to Remotion only when Docker has the `skillsstudio-motion:1` image (checked at most once a minute) or `SKILLSSTUDIO_MOTION=1` is set; otherwise every generated shot uses the video model. `SKILLSSTUDIO_MOTION=0` turns it off.

Start Docker Engine with Linux containers. From the repository root, build the local runtime once:

```sh
docker build -t skillsstudio-motion:1 runtime/remotion
```

For a Claude-compatible gateway, set these fields in the repository's Git-ignored `.env`, or point `SKILLSSTUDIO_MOTION_ENV_FILE` at a private file outside the checkout:

```dotenv
ANTHROPIC_BASE_URL=https://gateway.example.com
ANTHROPIC_AUTH_TOKEN=replace-with-your-token
ANTHROPIC_MODEL=your-gateway-model-id
```

A gateway that uses `x-api-key` can use `ANTHROPIC_API_KEY` instead of `ANTHROPIC_AUTH_TOKEN`. Optional `ANTHROPIC_DEFAULT_{HAIKU,SONNET,OPUS}_MODEL` aliases are supported. Each author invocation refreshes `skillsstudio-runtime.json` on the project's history volume with the URL and model settings. The token is provided separately in the author process environment. The host `.env` is never mounted or copied to either volume. Treat it as a secret and restrict local access. Rotate the token by editing `.env`; no image rebuild or session reset is needed.

Without a gateway, an `ANTHROPIC_API_KEY` works. A Claude.ai subscription login (`CLAUDE_CODE_OAUTH_TOKEN`) is not used: Anthropic does not allow third-party products to run on Claude.ai login unless approved. The CLI uses text-model credits from the configured account. No video-model key is needed for code shots. Without a working local image, credentials, or Docker engine, generation reports an error instead of switching to a video model.

Each project uses its own Docker source and history volumes (`ss-motion-…-src` and `…-history`) and stores the CLI session ID in its project directory. Keep those volumes to resume after a restart. Forked projects start separate sessions. No host directory or Docker socket is mounted. Only the author container receives the chosen credential. It uses Claude Code's noninteractive permission bypass with file tools; rendering runs separately without credentials or an external network. The CLI receives the storyboard, shot brief and director notes. Code shots are silent.

The skill library has separate Director and Remotion categories. Add an animation skill (for example, the bundled 科普示意动画) to the project recipe. Each Remotion author invocation receives those selected skills as a temporary Claude Code plugin. The director sees their names, not their implementation guides. Instruction markdown and example JS/TS(X) files are supported; hooks, binaries, installers and arbitrary executable tools are not mounted. Removing a skill stops offering it on subsequent jobs; it does not erase previous messages in the shared session or change an already-rendered clip.

For imported skills, set `target-agent: remotion` in `SKILL.md` frontmatter, or select **Remotion animation skills** in **Mine → Edit labels**. Names such as `remotion-best-practices` are recognized automatically. A generic animation or storyboarding skill stays in Director unless explicitly assigned.

Each accepted clip keeps `clip.mp4` and the exact input `source.tar` together. The app never extracts agent-provided archives on the host. Removing a project does not delete its Docker volumes; remove them separately when the animation workspace is no longer needed.

## Direct a Remotion shot over MCP

Keep SkillsLab open and enable the local agent connection in **Settings → Models & accounts**. Use the following tools from your MCP client. The external agent writes the plan. The animation agent still uses the separate credentials above.

1. Call `skillslab_overview`. Check `remotion.runtime` for the local runtime and `remotion.authorConfigured` for the author configuration. Neither check makes a paid request or tests the credentials against the provider.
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

## Verify without spending model credits

```sh
node runtime/remotion/smoke.mjs
node runtime/remotion/gateway-smoke.mjs
```

The first check renders and decodes a TSX scene. The second starts two real Claude CLI processes against a local fixture server, verifies both files and checks that the second model request includes the first turn.

Remotion is subject to the [Remotion License](https://www.remotion.dev/license), not the application's MIT license. Check eligibility before commercial use.
