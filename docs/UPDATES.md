# Updates

Written for the maintainer who ships releases.

Installed copies check a small signed file, the **feed**, for a newer version. If there is one, the app shows what changed and, if the user agrees, downloads it, checks it against the feed and installs it.

## How the app checks

- **When:** about 30 seconds after launch if the last check was more than 6 hours ago, and then once an hour on the same rule. Users can switch this off under Settings → Updates, or check by hand there (or with **Check for Updates…** in the macOS app menu). Development runs (`npm start`) and self-tests never check.
- **Not interrupting:** an automatic check that finds an update while a scout run, a pipeline job or a Lab generation is going shows only a dot on the settings icon. The dialog comes later, once the work is done, and only once per version per session. **Skip this version** stops automatic prompts for that version; checking by hand still shows it.
- **Channels:** `beta` and `stable`. A build follows the channel that matches its own version (a `-beta.N` build follows beta), and users can change it under Settings → Updates.
- **Where:** first the build's own link for the channel (a presigned OSS address, when the feeds sit on a private bucket), then `<SSLAB_UPDATE_URL>/<channel>.json` if the build has a public update address. Then `https://raw.githubusercontent.com/CristinaKepner/SkillsStudio/updates/<channel>.json`, which works only while the repository is public.
- **Trust:** a feed is used only if one of the keys in `src/main/update/pubkey.mjs` signed it (Ed25519 over the feed text), whichever host served it. Download links must be https. A downloaded file is kept only if its size and sha256 match the feed.

## How the app installs

**Download and install** downloads the file in the background into `<userData>/updates/<version>/`. Progress shows under Settings → Updates, with a **Cancel** button. When the file has been checked, the app offers **Restart and install** or **Install on quit**. If a scout run, a pipeline job or a Lab generation is still going, it warns that restarting would stop it.

| Copy | What happens |
|---|---|
| Windows, installed | The installer runs silently (`--updated /S`, plus `--force-run` to start the app again) into the folder it was installed in. No SmartScreen prompt, since the app downloaded the file itself. A per-user install needs no admin rights. |
| macOS, app in a folder the user can write (normally `/Applications`) | While the app still runs, the new app is copied out of the dmg into `updates/<version>/staged/` and checked: the same bundle id, the version the feed names (read from inside `app.asar`), and a valid code signature. A small script (`updates/swap.sh`) then waits for the app to quit, moves the old bundle to `updates/previous/`, moves the new one into its place and opens it. If the new version does not report that it started within two minutes, the script puts the old one back and opens that. The old bundle is deleted once the new one has started. Copies installed this way are not quarantined, so the `xattr` step is not needed again. |
| macOS, anything else (a folder the user cannot write, or run straight from Downloads) | The checked dmg is opened for the user to drag across. |
| Windows portable, Linux | The download opens in the browser. |

**Install on quit** does the same when the user next quits the app, without starting it again. The new version finishes the install on its next launch.

**After a restart**, the new version records that it started (`updates/started-<version>`) and deletes downloads for versions it has passed. If an install did not finish or was rolled back, the version that is still running says so once, in a dialog. On Windows that dialog can also open the installer normally.

Where to look when an install goes wrong: `updates/install.log` (the macOS script), `updates/result.json` (its last outcome) and `updates/pending.json` (an install waiting to be confirmed). `<userData>` is `~/Library/Application Support/SkillsLab Studio` on macOS and `%APPDATA%\SkillsLab Studio` on Windows. If a macOS update leaves no working app, the previous one is in `updates/previous/`: move it back to `/Applications`.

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

On a tag, the workflow checks that it matches `package.json` and opens a draft release. The build jobs attach the installers to the draft (release files do not count against the Actions artifact quota); the mac build is signed with the Developer ID, notarised and checked with Gatekeeper. The release job then publishes the draft, and the **Update feeds** workflow (`.github/workflows/feeds.yml`) runs `scripts/release-feed.mjs`, which:

- writes `beta.json` for every release, and also `stable.json` when the version has no pre-release tag;
- refuses to replace a feed that already offers a newer version (pass `--force` to override);
- commits the feeds to the `updates` branch and attaches them to the release;
- if OSS is configured, uploads the installers to `<prefix><version>/` first and the feeds to `<prefix><channel>.json` last, so no feed points at a file that is not there yet. Large files go up in 8 MB parts, six at a time, each part retried on its own (one request for a whole installer, from a runner abroad to a bucket in China, times out). On a private bucket the feed links each installer with a presigned address (10 years by default, `--link-days`).

Without the `UPDATE_SIGNING_KEY` secret the release still goes out, with a warning that no feed was written.

If the feeds step fails after the release is out, run it again by hand: Actions → **Update feeds** → Run workflow, with the tag (e.g. `v0.4.0-beta.16`). It downloads the installers from the release and redoes the uploads and feeds.

To try a feed locally before tagging:

```sh
node scripts/release-feed.mjs --dir <folder with the installers> --out /tmp/feed --version 0.4.0-beta.11 \
  --repo CristinaKepner/SkillsStudio --key ~/.config/skillslab/update-signing-key.pem
SKILLSLAB_UPDATE_FEED=/tmp/feed/beta.json npm start        # checks even an unpackaged run
```

`SKILLSLAB_UPDATE_FEED` also takes an http(s) URL, and `{channel}` in it is replaced by the channel name. With a local `http://` feed, plain-http download links are accepted too. An unpackaged run only downloads, verifies and opens the file, never replacing anything. `SKILLSLAB_NO_UPDATE=1` turns checking off. A just-installed version still confirms that it started even with checking off.

Tests: `tests/update.test.mjs` covers the feed, `tests/update-install.test.mjs` covers downloading, staging and the real swap script under `/bin/sh` (swap, rollback, install on quit), and `tests/update-flow.test.mjs` runs the whole updater against a stand-in for Electron. The release workflow also stages the real dmg on macOS (self-test phase `update`) and runs the Windows installer silently, first as an install and then as an update.

## One-time setup

**Signing key.** `node scripts/update-keygen.mjs` writes the private key to `~/.config/skillslab/update-signing-key.pem` (mode 600) and prints the public key for `src/main/update/pubkey.mjs`. Then:

```sh
gh secret set UPDATE_SIGNING_KEY < ~/.config/skillslab/update-signing-key.pem
```

Keep a second copy in a password manager. Losing the key means existing installs can no longer be told about updates until users install a build with the new key by hand. To rotate the key, add the new public key next to the old one, ship a release, and only then sign with the new key.

**Where the feeds are served.** Pick one or both:

- **OSS, private bucket (what we use):** repository variable `SSLAB_UPDATE_OSS_PREFIX` (`skillslab/updates-v1/`) and the secret `OSS_CONFIG` (the same JSON as `~/.config/skillslab/oss.json`). At build time `scripts/build-defaults.mjs` writes a presigned link per channel (`<prefix>beta.json`, `<prefix>stable.json`, 10 years) into the build's defaults; a link names the object, not its contents, so it keeps working as each release replaces the feed. The release job uploads the installers and feeds there. Only the AccessKeyId and signatures end up in the package. Two consequences: the links stop working if that AccessKey is disabled or rotated (installed copies then fall back to the next address and need one manual install of a newer build), and the variable and secret must be set before building the releases that should read them.
- **Public OSS prefix, CDN or any https host:** additionally set `SSLAB_UPDATE_URL` to the public address of the prefix (e.g. `https://cdn.example.com/skillslab/releases`). Then builds read `<SSLAB_UPDATE_URL>/<channel>.json` and the feeds link plain addresses, with nothing that expires.
- **GitHub:** nothing to configure. The `updates` branch is written either way, and builds read it as soon as the repository is public.

## Not yet

- Downloading in the background without asking, a staged rollout, and delta downloads.
