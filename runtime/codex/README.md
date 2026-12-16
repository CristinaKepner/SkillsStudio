# Shared Codex CLI

The Director and Remotion use the same pinned native CLI. Each agent keeps its own permissions, credentials and session state. The Director runs read-only decisions in temporary directories. The animation agent resumes a writable workspace per project.

## Development

From the repository root, run `npm run codex:install` with Node matching your platform and architecture. Run `npm run director:check` for local integration tests. The CLI is installed under `runtime/codex/node_modules`. The [Remotion renderer](../remotion/README.md) is optional.

## Desktop builds

The electron-builder afterPack hook installs the locked package for the target OS and CPU in a temporary directory. It copies the native binary, helpers, resources and license into `process.resourcesPath/runtime/codex` before signing. Build machines need npm with `--os` and `--cpu` support and registry access or a populated npm cache.

Windows, macOS and Linux each support x64 and arm64. A universal macOS app carries both architectures. The running process selects its matching binary. A missing binary stops the operation. The app never searches PATH or accepts a system CLI override.
