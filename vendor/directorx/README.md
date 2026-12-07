# DirectorX for SkillsStudio

This source snapshot integrates DirectorX revision `4e117947223866f7286bd8f974931e2e790e32c3` into the SkillsStudio lab. It runs the original Electron editor, Three.js viewport, timeline, keyframe and dialogue editors, lighting, terrain workers, reconstruction tools and media exporters. Host integration starts it with one project folder, profile and runtime per lab.

## Build and launch

Use Node 22.13 or newer with npm. From this directory run `npm ci` followed by `npm run build`. This builds the desktop process, local core, UI, asset workers, CLI and MCP stdio server in `apps/desktop/out`. macOS builds use Xcode command line tools to compile the Vision OCR helper. The desktop runtime includes ONNX CPU binaries; FFmpeg and inference models are resolved by the editor when the relevant feature is used. Windows and macOS packaging use their respective Electron targets and signing configuration.

The host opens Electron with `apps/desktop --skillslab-stage --studio-project <absolute project.dxproj>` and dedicated `DX_USER_DATA` and `DX_RUNTIME_DIR` paths. Opening the same project again activates its existing window. The window announces its selected scene in `DX_RUNTIME_DIR/studio.ready`. The core stores edits and undo history in the project. The app keeps volatile runtime records in the dedicated runtime folder.

For one agent message the host starts `node apps/desktop/out/mcp-server.mjs --studio-project <absolute project.dxproj> --turn <uuid>` with the same runtime directory. Tools operate with the normal director role. The open viewport supplies the scene scope. The local broker revokes the lease on disconnect, change of active scene or branch, or the two-hour expiry. Character reshape confirmation and single-message prop shape grants use the original editor controls.

## Scene libraries

Blank Terrain is a locally generated 64 × 64 metre editable ground. The original terrain brushes, compound vegetation recipes and companion placement rules use the 234 normalized, hash-verified offline prefab meshes and original preset cards. They support placement and scattering while painting.

The scene picker lists 19 private cloud templates, including six interiors, four cities and nine landscapes. Selecting a template retrieves a private, pinned archive on first use, verifies it, and imports editable objects and meshes into a new scene. A successful download is cached on the machine. Each template contains scene data and geometry only. The private online model catalog provides additional individual assets, and the Local Archive source accepts normalized (`index.json`) and original (`catalog/templates.json`) collections. Original archives may use a verified converter from an existing DirectorX installation. See [desktop third-party notices](apps/desktop/THIRD_PARTY_NOTICES.md) for attribution and the native dependencies' notices in `apps/desktop/licenses`.

To reproduce template hashes follow the conversion and publishing commands in [the host setup guide](../../docs/DIRECTORX.md). Publishing is explicit and requires authorized OSS credentials. No personal DirectorX projects or credentials are part of the snapshot.
