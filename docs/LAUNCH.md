# Launch checklist (maintainer)

## 1. Create the repository

On github.com, create an **empty** repository (no README, no .gitignore, no licence) named `skillslab-studio` under your account, then:

```sh
cd skillslab-studio
git remote -v                      # origin should be git@github.com:<you>/skillslab-studio.git
git push -u origin main
```

If the repository is private, the default shared-library URL in Settings (`raw.githubusercontent.com/.../resources/catalog.json`) will 404 until the repository is public or you point it at your own host — that is cosmetic, the bundled library works offline.

## 2. First release

```sh
npm test
npm run build:catalog              # only when the research workspace changed
git tag v0.1.0 && git push --tags  # triggers .github/workflows/release-mac.yml on macos-15
```

The workflow builds `.dmg` and `.zip` for arm64 and x64 and attaches them to the release. The build is unsigned unless you add the secrets below, so the release notes tell users to run `xattr -dr com.apple.quarantine`.

**To sign and notarise instead**, add repository secrets: `CSC_LINK` (base64 of a Developer ID Application .p12), `CSC_KEY_PASSWORD`, `APPLE_ID`, `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`. Nothing else changes.

**Local build on a Mac:** `npm run dist:mac` (or `dist:mac:universal`). On Linux, `npx electron-builder --linux dir` is a quick packaging smoke test — the packed app passes the driver, UI and media self-test phases.

### A test DMG without a Mac

On Linux (what the maintainer's dev box does):

```sh
node scripts/make-icns.mjs build/icon.icns            # electron-builder would otherwise call macOS's sips
cp <ffmpeg-darwin-arm64> node_modules/ffmpeg-static/ffmpeg   # the target's ffmpeg, from the ffmpeg-static release
npx electron-builder --mac dir --arm64 -c.mac.identity=null
xorriso -as mkisofs -V "SkillsLab Studio" -hfsplus -R -o SkillsLab-Studio-<v>-arm64.dmg <staging dir with the .app and an Applications symlink>
node scripts/oss-put.mjs SkillsLab-Studio-<v>-arm64.dmg skillslab/releases/<v>/SkillsLab-Studio-<v>-arm64.dmg --presign-days 30
```

The image is an HFS+ volume with an Apple partition map, uncompressed. The app inside is not signed, so the tester runs `xattr -cr` and `codesign --force --deep --sign -` on it once (the DMG carries a note saying so). The GitHub workflow on macOS produces a properly ad-hoc-signed, compressed DMG instead.

### Updates

Installed copies learn about new releases from a signed feed the release job writes. Set it up once, as [UPDATES.md](UPDATES.md) describes: the `UPDATE_SIGNING_KEY` secret, and where the feeds are served (`SSLAB_UPDATE_URL`, or the `updates` branch once the repository is public). Put what changed in `docs/notes/<version>.md` before tagging.

## 3. Publish the shared skill library (optional)

See [SHARED_LIBRARY.md](SHARED_LIBRARY.md). Short version:

```sh
# ~/.config/skillslab/oss.json holds region, bucket, accessKeyId, accessKeySecret (chmod 600)
node scripts/publish-oss.mjs --from resources --prefix skillslab/library/ --dry-run
node scripts/publish-oss.mjs --from resources --prefix skillslab/library/
```

Paste the printed catalog URL into the app's **Library → Shared libraries → Library URLs**, or set `registryUrls` in `src/main/settings.mjs` so every user gets it by default.

## 4. Before making the repository public

- [ ] `node scripts/check-public.mjs` reports no **block** findings (CI runs it too).
- [ ] Decide about its **review** findings: the bundled skills name internal products (MOSS, DirectorX, LibTV) in roughly 290 lines, because that is where the analysis came from. Either leave them (they are just names), or add replacements to `scripts/build-catalog.mjs` and rebuild.
- [ ] The 135 Flova-sourced entries under `skills/director/` may be redistributed (see NOTICE.md); otherwise drop them from `scripts/build-catalog.mjs`.
- [ ] `resources/` holds no third-party prompt text, work titles, creator handles or source URLs (the build script strips them; spot-check a `craft-*/SKILL.md` and a `templates/*.json`).
- [ ] The screenshots in `docs/img/` show only your own test data.
- [ ] `NOTICE.md` still describes what actually ships.
- [ ] Decide whether to enable private vulnerability reporting and Discussions.
