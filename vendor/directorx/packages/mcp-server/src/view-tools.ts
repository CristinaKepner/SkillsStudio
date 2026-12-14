import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StageViewRequest, StageViewTarget } from "@dx/contracts";
import type { CoreLike } from "./tools";
import { read, wrap } from "./previs-registration";

export function registerViewTools(server: McpServer, core: CoreLike) {
  server.registerTool(
    "previs_view_status",
    {
      title: "Inspect the active desktop viewport",
      inputSchema: StageViewTarget.shape,
      description:
        "Read the active scene clock in integer microseconds, playback, selection and timeline display. Requires the desktop editor for this project.",
      annotations: read,
    },
    (args) =>
      wrap(() =>
        core.call("stage.view", { ...args, control: { action: "status" } }),
      ),
  );
  server.registerTool(
    "previs_view_control",
    {
      title: "Control the active 3D editor",
      inputSchema: StageViewRequest.shape,
      description:
        "Open the scene, seek, play, pause, reveal (replay the scene being built piece by piece in front of the person), frame (point the free view at objectIds, or the whole scene, with a few metres around), select an object, switch view or panel, expand tracks, set zoom, or operate handheld capture. Open the cameras panel before handheld_start. After stopping, read handheld_draft and commit its operations with previs_apply. history asks the person to undo or redo the current project step at an exact expectedHead. In film view, record_dialogue asks the user to enable the microphone for an existing clip and confirms actual recorder startup. glb opens a native save dialog. multicam_candidates analyzes the chosen cameras. Reads and playback require the matching active desktop scene. Use previs_view_status after a change to read current UI state.",
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    (args) => wrap(() => core.call("stage.view", args)),
  );
}
