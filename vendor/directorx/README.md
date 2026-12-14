# DirectorX for SkillsStudio

This source snapshot integrates DirectorX revision `4e117947223866f7286bd8f974931e2e790e32c3` into the SkillsStudio lab. It runs the original Electron editor, Three.js viewport, timeline, keyframe and dialogue editors, lighting, terrain workers, reconstruction tools and media exporters. Host integration starts it with one project folder, profile and runtime per lab.

## Build and launch

Use Node 22.13 or newer with npm. From this directory run `npm ci` followed by `npm run build`. This builds the desktop process, local core, UI, asset workers, CLI and MCP stdio server in `apps/desktop/out`. macOS builds use Xcode command line tools to compile the Vision OCR helper. The desktop runtime includes ONNX CPU binaries; FFmpeg and inference models are resolved by the editor when the relevant feature is used. Windows and macOS packaging use their respective Electron targets and signing configuration.

SkillsStudio attaches a project-scoped Electron WebContentsView to its main window. The host keeps the lab canvas mounted underneath. Back to lab canvas detaches the editor and pauses playback and capture. Reopening reattaches the same view. Each lab owns its project folder, browser session, core service and runtime directory. The selected scene is recorded in that directory's `studio.ready` file for the lab’s Agent. Edits and undo history are stored in the project.

For one agent message the host starts `node apps/desktop/out/mcp-server.mjs --studio-project <absolute project.dxproj> --turn <uuid>` with the same runtime directory. Tools operate with the normal director role. The open viewport supplies the scene scope. The local broker revokes the lease on disconnect, change of active scene or branch, or the two-hour expiry. Character reshape confirmation and single-message prop shape grants use the original editor controls.

## Asset library

The Assets panel opens on Objects. Its 3,553 cards use 320 × 240 previews rendered from the corresponding OSS meshes. The Scenes tab contains 163 archived sets and an editable 64 × 64 metre blank terrain. Archive descriptions identify partial reconstructions. Adding an object edits the current scene. Importing a set appends a separate scene. Both operations are undoable.

Nineteen sets and the blank terrain use normalized DirectorX scene packages. Other sets are drawn from verified self-contained GLBs. The importer preserves named set pieces, transforms, vertex colours and embedded ground textures, and reduces dense geometry for real-time editing. Imported geometry belongs to the project. The terrain tools fetch the 234 normalized meshes used by brushes and vegetation companions on demand. Cached files are verified against fixed SHA-256 digests.

See the [host setup and publishing guide](../../docs/DIRECTORX.md) for OSS access and reproducible catalog preparation, and the [third-party notices](apps/desktop/THIRD_PARTY_NOTICES.md) for attribution.
