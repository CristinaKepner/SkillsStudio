# Contributing

Issues and pull requests are welcome, especially: template cards for techniques the app gets wrong, support for a video site, and translations.

## Setup

```sh
npm install
npm start                      # run the app
npm test                       # unit tests, no network, no API key
npm run build:catalog          # rebuild resources/ (needs the research workspace)
```

The self test runs inside the real app:

```sh
SKILLSLAB_SELFTEST=$PWD/tests/electron-selftest.mjs \
SELFTEST_OUT=/tmp/sslab-selftest SELFTEST_PHASES=driver,ui npm start
```

Phases: `driver` (fixture page that imitates X, asserts the account-action gate), `live` (real x.com), `ui` (screenshots every page), `media` (needs `SELFTEST_VIDEO=<file>`), `llm` and `scout` (real API calls — these cost money). Results and screenshots land in `SELFTEST_OUT`.

On a headless Linux box: `electron --no-sandbox --ozone-platform=headless --disable-gpu .`

## House style

- No build step, no framework, no bundler. ES modules in the main process, plain DOM in the renderer.
- Everything that can be a pure function lives in a module with no Electron import and gets a unit test (`scout/policy.mjs`, `scout/keys.mjs`, `media/analyze.mjs`'s parsers, `distill`'s path and zip helpers).
- Never interpolate a value into a string that becomes code or a URL path. Page-script arguments are JSON; file paths are checked with `within()` or `safeRelPath()`.
- Comments say why, not what.
- Renderer text goes through `textContent` or `md.render`. No `innerHTML` with model or page output.

## Adding a skill to the bundled library

Library skills are generated, not hand-written: add the source folder to `SOURCES` in `scripts/build-catalog.mjs`, re-run it, and check the diff — the script strips third-party prompt text, work titles, creator handles and source URLs, and you are responsible for confirming that nothing of someone else's survived into `resources/`.

## Pull requests

Say what you changed and how you checked it. If the change touches the scout, say which self-test phase you ran. CI runs the unit tests on Node 22.
