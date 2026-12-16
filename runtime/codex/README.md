# Shared Codex CLI

The Director and Remotion use the same pinned native CLI. Each agent keeps its own permissions, credentials and session state. The Director runs read-only decisions in temporary directories. The animation agent resumes a writable workspace per project.

## Desktop app

On startup the main window loads first. The app then checks its private cache under `app.getPath('userData')/runtime/codex/<version>-<platform>-<arch>`. A missing or incomplete installation triggers a background download. Both agents wait for the same installation and continue automatically. Once installed, the runtime check works offline. Model requests still need access to the configured endpoint.

The installer contains the license and lockfile. The app downloads the matching platform archive from the npm registry, verifies the lockfile's SHA-512 digest, extracts the native tools and checks the CLI version before publishing the installation. The initial download for macOS arm64 is about 141 MB, with about 356 MiB installed. Allow additional space for the temporary archive. Failed downloads retry on the next launch or agent request.

Windows, macOS and Linux each support x64 and arm64. Universal macOS builds select the running process architecture. SkillsLab never searches PATH or accepts a system CLI override.

## Development

Running `npm start` uses the same startup flow. Standalone Node test scripts can use a separate checkout-local install. Run `npm run codex:install` from the repository root, then `npm run director:check` to exercise the CLI with fixture responses. The [Remotion renderer](../remotion/README.md) is optional.
