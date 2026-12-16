# Shared Codex CLI

The Director and Remotion use the same pinned native CLI. Each agent keeps its own permissions, credentials and session state. Director chat resumes a read-only thread under each project’s `director/` directory. Structured planning runs in temporary directories. The animation agent resumes a writable workspace per project.

## Desktop app

On startup the main window loads first. The app then checks its private cache under `app.getPath('userData')/runtime/codex/<version>-<platform>-<arch>`. A missing or incomplete installation triggers a background download. Both agents wait for the same installation and continue automatically. Once installed, the runtime check works offline. Model requests still need access to the configured endpoint.

The installer contains the license and lockfile. The app downloads the matching platform archive from the npm registry, verifies the lockfile's SHA-512 digest, extracts the native tools and checks the CLI version before publishing the installation. The initial download for macOS arm64 is about 141 MB, with about 356 MiB installed. Allow additional space for the temporary archive. Failed downloads retry on the next launch or agent request.

Windows, macOS and Linux each support x64 and arm64. Universal macOS builds select the running process architecture. SkillsLab never searches PATH or accepts a system CLI override.

## Development

Running `npm start` uses the same startup flow. Standalone Node test scripts can use a separate checkout-local install. Run `npm run codex:install` from the repository root, then `npm run director:check` to exercise the CLI with fixture responses. The [Remotion renderer](../remotion/README.md) is optional.

## Director project sessions

The app stores the Director thread ID and Codex history in the project directory. Forks start with a separate thread. A failed or cancelled CLI turn invalidates the thread pointer so the next turn can recover from saved project chat. Treat local thread logs as private project data.

Each chat turn starts an authenticated loopback MCP server on a dynamic port and closes it on completion. The server only exposes the current project’s tools. It does not require external agent access to be enabled. Project and skill reads, editing requests, questions and generation proposals use tools. Planning and recipe changes are committed by the host after the chat response. Stage calls can change the scene immediately. Sharing frames requires consent and paid generation still requires the user to confirm.

Use a tool-capable endpoint. The proxy forwards the project tool schemas to Responses, Chat Completions and Messages providers. Chat returns plain text. The separate planner still expects a structured plan.
