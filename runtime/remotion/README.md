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

Verify without spending model credits:

```sh
node runtime/remotion/smoke.mjs
node runtime/remotion/gateway-smoke.mjs
```

The first check renders and decodes a TSX scene. The second starts two real Claude CLI processes against a local fixture server, verifies both files and checks that the second model request includes the first turn.

Remotion is subject to the [Remotion License](https://www.remotion.dev/license), not the application's MIT license. Check eligibility before commercial use.
