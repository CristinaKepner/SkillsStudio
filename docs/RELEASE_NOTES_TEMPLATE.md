Download the `.dmg` for your chip. The build is unsigned, so run this once after moving it to Applications:

```sh
xattr -dr com.apple.quarantine "/Applications/SkillsLab Studio.app"
```

Then install ffmpeg (`brew install ffmpeg`), add your Anthropic API key in Settings, and log in to X once in the scout window.
