# Updates

Written for the maintainer who ships releases.

Installed copies check a small signed file, the **feed**, for a newer version. If there is one, the app shows what changed and opens the download for that computer in the browser. Version 0.4 only notifies; the app does not install anything itself yet.

## How the app checks

- **When:** about 30 seconds after launch if the last check was more than 6 hours ago, and then once an hour on the same rule. Users can switch this off under Settings → Updates, or check by hand there (or with **Check for Updates…** in the macOS app menu). Development runs (`npm start`) and self-tests never check.
- **Not interrupting:** an automatic check that finds an update while a scout run, a pipeline job or a Lab generation is going shows only a dot on the settings icon. The dialog comes later, once the work is done, and only once per version per session. **Skip this version** stops automatic prompts for that version; checking by hand still shows it.
- **Channels:** `beta` and `stable`. A build follows the channel that matches its own version (a `-beta.N` build follows beta), and users can change it under Settings → Updates.
- **Where:** first `<SSLAB_UPDATE_URL>/<channel>.json`, if the build has an update address. Then `https://raw.githubusercontent.com/CristinaKepner/SkillsStudio/updates/<channel>.json`, which works only while the repository is public.
- **Trust:** a feed is used only if one of the keys in `src/main/update/pubkey.mjs` signed it (Ed25519 over the feed text), whichever host served it. Download links must be https. Each file's sha256 is listed in the feed, ready for the in-app installer.

## The feed

`beta.json` and `stable.json`, each an envelope:

```json
{ "format": 1, "keyId": "d0ce2cf849ac2d27", "payload": "{…the feed as text…}", "signature": "…" }
```

The payload:

| Field | Meaning |
|---|---|
| `version` | The release, e.g. `0.4.0-beta.11`. Ordered like semver (`beta.10` > `beta.9`). |
| `notes.zh`, `notes.en` | What changed, one line each. Shown in the user's interface language. |
| `assets` | `darwin-arm64`, `darwin-x64`, `win32-x64` (installer), `win32-x64-portable`, `linux-x64`. Each entry has `name`, `url`, `size` and `sha256`. An Intel build running under Rosetta is offered `darwin-arm64`. |
| `page` | The GitHub release page, for computers with no matching file. |
| `minimumVersion` | Optional. Installs older than this must update: the dialog has no **Skip** button. |
| `minimumSystemVersion` | `{darwin, win32}`. Older systems are told the release needs a newer OS instead of being sent a file that will not run. The macOS value is the built app's `LSMinimumSystemVersion`. |

## Shipping a release

1. Raise `version` in `package.json`.
2. Write what changed in `docs/notes/<version>.md`:

   ```markdown
   ## zh
   - 混合切镜和叠化时的剪辑修好了
   ## en
   - Fixed the edit when cuts and dissolves are mixed
   ```

3. Tag and push: `git tag v<version> && git push --tags`.

The release job checks that the tag matches `package.json`, attaches the installers to the GitHub release, and then runs `scripts/release-feed.mjs`, which:

- writes `beta.json` for every release, and also `stable.json` when the version has no pre-release tag;
- refuses to replace a feed that already offers a newer version (pass `--force` to override);
- commits the feeds to the `updates` branch and attaches them to the release;
- if OSS is configured, uploads the installers to `<prefix><version>/` first and the feeds to `<prefix><channel>.json` last, so no feed points at a file that is not there yet.

Without the `UPDATE_SIGNING_KEY` secret the release still goes out, with a warning that no feed was written.

To try a feed locally before tagging:

```sh
node scripts/release-feed.mjs --dir <folder with the installers> --out /tmp/feed --version 0.4.0-beta.11 \
  --repo CristinaKepner/SkillsStudio --key ~/.config/skillslab/update-signing-key.pem
SKILLSLAB_UPDATE_FEED=/tmp/feed/beta.json npm start        # checks even an unpackaged run
```

`SKILLSLAB_UPDATE_FEED` also takes an http(s) URL, and `{channel}` in it is replaced by the channel name. `SKILLSLAB_NO_UPDATE=1` turns checking off.

## One-time setup

**Signing key.** `node scripts/update-keygen.mjs` writes the private key to `~/.config/skillslab/update-signing-key.pem` (mode 600) and prints the public key for `src/main/update/pubkey.mjs`. Then:

```sh
gh secret set UPDATE_SIGNING_KEY < ~/.config/skillslab/update-signing-key.pem
```

Keep a second copy in a password manager. Losing the key means existing installs can no longer be told about updates until users install a build with the new key by hand. To rotate the key, add the new public key next to the old one, ship a release, and only then sign with the new key.

**Where the feeds are served.** Pick one or both:

- **OSS (or any https host):** repository variable `SSLAB_UPDATE_URL` (the public https address of the prefix, e.g. `https://cdn.example.com/skillslab/releases`), plus `SSLAB_UPDATE_OSS_PREFIX` (e.g. `skillslab/releases/`) and the secret `OSS_CONFIG` (the same JSON as `~/.config/skillslab/oss.json`) for the release job to upload. The prefix has to be publicly readable, either public-read or behind a CDN: presigned links expire, and builds keep the address for good. `SSLAB_UPDATE_URL` is also written into the build's defaults, so set it before building the releases that should read it.
- **GitHub:** nothing to configure. The `updates` branch is written either way, and builds read it as soon as the repository is public.

## Not yet

- **Installing in place.** On Windows, run the downloaded installer silently. On macOS, replace the app bundle while it is closed and keep the old one until the new one starts. After that: download in the background and install on quit, and a staged rollout.
- **macOS signing.** Builds are ad-hoc signed and not notarised, so macOS still asks for the `xattr` step after each manual install. A Developer ID would remove it.
