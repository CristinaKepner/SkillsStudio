# Run Remotion shots

Start Docker Engine with Linux containers. From the repository root, build the local runtime once:

```sh
docker build -t skillsstudio-motion:1 runtime/remotion
```

Launch SkillsStudio with `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) or `ANTHROPIC_API_KEY` in its environment. The CLI runs under that account and incurs text-model usage. No video-model key is needed for code shots. Without a working local image, credentials, or Docker engine, generation reports an error instead of switching to a video model.

Each project uses its own Docker source and history volumes (`ss-motion-…-src` and `…-history`) and stores the CLI session ID in its project directory. Keep those volumes to resume after a restart. Forked projects start separate sessions. No host directory or Docker socket is mounted. Only the author container receives the chosen credential. It uses Claude Code's noninteractive permission bypass with file tools; rendering runs separately without credentials or an external network. The CLI receives the storyboard, shot brief and director notes. Code shots are silent.

Each accepted clip keeps `clip.mp4` and the exact input `source.tar` together. The app never extracts agent-provided archives on the host. Removing a project does not delete its Docker volumes; remove them separately when the animation workspace is no longer needed.

Verify without spending model credits:

```sh
node runtime/remotion/smoke.mjs
docker run --rm -i --network=none --user node --cap-drop=ALL --security-opt=no-new-privileges skillsstudio-motion:1 node < runtime/remotion/session-smoke.cjs
```

The first check renders and decodes a TSX scene. The second starts two real Claude CLI processes against a local fixture server, verifies both files and checks that the second model request includes the first turn.

Remotion is subject to the [Remotion License](https://www.remotion.dev/license), not the application's MIT license. Check eligibility before commercial use.
