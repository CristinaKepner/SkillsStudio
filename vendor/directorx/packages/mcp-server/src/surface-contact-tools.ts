import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { SurfaceContactRequest } from "@dx/contracts";
import { read, wrap } from "./previs-registration";
import type { CoreLike } from "./tools";

export function registerSurfaceContactTools(server: McpServer, core: CoreLike): void {
  server.registerTool("previs_surface_contact", {
    title: "Measure contact against a posed mesh surface",
    description:
      "Inspect 1–24 explicit scene times (integer microseconds) in one exact scene revision. Choose an L2 skinned actor's hand, forearm or foot, and a target prop, ground, or region of a skinned actor. " +
      "Finger and toe skin is included in hand and foot. For self checks choose a different body region, for example sourcePart:rightForearm and target:{kind:'object',objectId:actorId,part:'torso'}. " +
      "Uses the same deformation as the renderer after actions, pose layers and IK. Each sample reports the smallest triangle-to-triangle distance in metres, both world points, the target's triangle normal, and separated/near/intersects or contained for closed primitives. " +
      "The default near tolerance is 0.015 m. Intersects includes exact touching; proximity and intersection are geometry observations, not confirmed support or signed penetration depth. Hidden, missing and unsupported surfaces report unavailable with the reason. Local read-only check; requires an open desktop project.",
    inputSchema: SurfaceContactRequest.shape,
    annotations: read,
  }, args => wrap(() => core.call("surface.contact", args)));
}
