**macOS**: download the `.dmg` for your chip. The build is unsigned, so run this once after moving it to Applications:

```sh
xattr -dr com.apple.quarantine "/Applications/SkillsLab Studio.app"
```

**Windows 10/11 (x64)**: run `SkillsLab-Studio-…-setup-x64.exe` (installs for your user, no admin). It is unsigned, so SmartScreen asks once: **More info → Run anyway**. The `-win-x64.zip` is the portable version.

Then pick a model provider in Settings and paste a key. ffmpeg ships with the app; yt-dlp is optional (YouTube and Bilibili links).
