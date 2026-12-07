**macOS**: download the `.dmg` for your chip. The build is unsigned, so run this once after moving it to Applications:

```sh
xattr -dr com.apple.quarantine "/Applications/SkillsLab Studio.app"
```

**Windows 10/11 (x64)**: run `SkillsLab-Studio-…-setup-x64.exe` (installs for your user, no admin). It is unsigned, so SmartScreen asks once: **More info → Run anyway**. The `-portable-x64.exe` runs without installing.

Then pick a model provider in Settings and paste a key. ffmpeg is downloaded the first time it is needed (about 30 MB) unless one is installed; yt-dlp is optional (YouTube and Bilibili links).
