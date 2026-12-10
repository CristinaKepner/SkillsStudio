# Run Remotion shots

Start Docker Engine with Linux containers. From the repository root, build the local runtime once:

```sh
docker build -t skillsstudio-motion:1 runtime/remotion
```

Rebuild the image after updating `runtime/remotion/render.cjs`. Transparent overlays require the updated renderer.

In Lab, open a shot and click **Add Remotion layer**. Enter the animation content, exact text, placement, and shot-relative times. Set visual style and motion direction when needed. **Save brief** saves without model calls. **Generate layer** asks for confirmation before generation. After composition, use **Original** and **Composite** to compare the results. **Remove layer** restores the original clip.

You can also ask the Lab director, for example, "给第 3 镜叠加一个左下角标题，从第 1 秒淡入，第 4 秒淡出，保留原画面和声音。" Confirm the proposed generation for that shot. The UI shows the same structured brief that the director writes.

The director stores the request in `shots[].overlay`, separately from the base shot description. The object contains `brief`, exact on-screen `text`, `placement`, shot-relative `start` and `end` seconds, `style`, and `animation`. A null value means no overlay. The renderer enforces the time window at 24 fps. Base animation and overlay authoring use the same project agent session and animation skills, with separate source IDs. Remotion renders a silent ProRes 4444 layer with alpha. FFmpeg composites the layer over the base and retains the base audio. Revising the overlay reuses the original base rather than compositing onto an earlier overlay. Automatic object tracking and speech transcription are not supported.

For a Claude-compatible gateway, set these fields in the repository's Git-ignored `.env`, or point `SKILLSSTUDIO_MOTION_ENV_FILE` at a private file outside the checkout:

```dotenv
ANTHROPIC_BASE_URL=https://gateway.example.com
ANTHROPIC_AUTH_TOKEN=replace-with-your-token
ANTHROPIC_MODEL=your-gateway-model-id
```

A gateway that uses `x-api-key` can use `ANTHROPIC_API_KEY` instead of `ANTHROPIC_AUTH_TOKEN`. Optional `ANTHROPIC_DEFAULT_{HAIKU,SONNET,OPUS}_MODEL` aliases are supported. Each author invocation refreshes `skillsstudio-runtime.json` on the project's history volume with the URL and model settings. The token is provided separately in the author process environment. The host `.env` is never mounted or copied to either volume. Treat it as a secret and restrict local access. Rotate the token by editing `.env`; no image rebuild or session reset is needed.

Without a gateway, official `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` credentials still work. The CLI uses text-model credits from the configured account. No video-model key is needed for code shots. Without a working local image, credentials, or Docker engine, generation reports an error instead of switching to a video model.

Each project uses its own Docker source and history volumes (`ss-motion-…-src` and `…-history`) and stores the CLI session ID in its project directory. Keep those volumes to resume after a restart. Forked projects start separate sessions. No host directory or Docker socket is mounted. Only the author container receives the chosen credential. It uses Claude Code's noninteractive permission bypass with file tools; rendering runs separately without credentials or an external network. The CLI receives the storyboard, shot brief and director notes. Code shots are silent.

The skill library has separate Director and Remotion categories. Add an animation skill (for example, the bundled 科普示意动画) to the project recipe. Each Remotion author invocation receives those selected skills as a temporary Claude Code plugin. The director sees their names, not their implementation guides. Instruction markdown and example JS/TS(X) files are supported; hooks, binaries, installers and arbitrary executable tools are not mounted. Removing a skill stops offering it on subsequent jobs; it does not erase previous messages in the shared session or change an already-rendered clip.

For imported skills, set `target-agent: remotion` in `SKILL.md` frontmatter, or select **Remotion animation skills** in **Mine → Edit labels**. Names such as `remotion-best-practices` are recognized automatically. A generic animation or storyboarding skill stays in Director unless explicitly assigned.

Each accepted clip keeps `clip.mp4` and the exact input `source.tar` together. The app never extracts agent-provided archives on the host. Removing a project does not delete its Docker volumes; remove them separately when the animation workspace is no longer needed.

Verify without spending model credits:

```sh
node runtime/remotion/smoke.mjs
node runtime/remotion/gateway-smoke.mjs
```

The first check renders and decodes a TSX scene. The second starts two real Claude CLI processes against a local fixture server, verifies both files and checks that the second model request includes the first turn.

Remotion is subject to the [Remotion License](https://www.remotion.dev/license), not the application's MIT license. Check eligibility before commercial use.
