import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { DxError, NativeConstructionRequest, NativeTerrainRequest, TerrainCancelRequest, TerrainCatalogRequest, TerrainInspectRequest } from "@dx/contracts";
import type { PrevisFocus } from "./previs-tools";
import { read, wrap, write } from "./previs-registration";
import type { CoreLike } from "./tools";

export function registerTerrainTools(server: McpServer, core: CoreLike, focus?: PrevisFocus): void {
  const scoped = (method: string, args: Record<string, unknown>) => wrap(() => {
    if (focus && ([ "projectId", "branchId", "nodeId", "sceneId" ] as const).some(key => key in args && args[key] !== focus[key]))
      throw new DxError("state.stale", {reason:"terrain-captured-scene-moved"});
    return core.call(method,args);
  });
  server.registerTool("previs_terrain_presets", {
    description:"Browse the native terrain panel's ground starters, landforms, materials, paving, water, vegetation, road, wall and fence styles. Filter by category or English/Chinese name; use offset to read subsequent pages.",
    inputSchema:TerrainCatalogRequest, annotations:read,
  }, args => wrap(() => core.call("terrain.catalog",args)));
  server.registerTool("previs_terrain_inspect", {
    description:"Inspect a scene's editable ground, road and wall IDs, eligible scatter sources and world heights. Supply samples as [X,Z] metres. A null height is outside editable ground. Supply objectId to read editable path controls in world XYZ metres or reusable surface material indices.",
    inputSchema:TerrainInspectRequest, annotations:read,
  }, args => scoped("terrain.inspect",args));
  server.registerTool("previs_edit_terrain", {
    description:"Apply one undoable native terrain brush stroke in the exact scene revision. Contacts are XYZ metres, Y up. Create ground, sculpt, apply a terrain/paving/water/plant preset, paint a material, place or scatter vegetation, or erase water/scatter. Find card IDs with previs_terrain_presets. For a drawn water outline use area=true with at least 3 non-collinear boundary points. For standalone models supply one point. Inspect heights and materials with previs_terrain_inspect.",
    inputSchema:NativeTerrainRequest, annotations:write,
  }, args => scoped("terrain.brush",args));
  server.registerTool("previs_edit_construction", {
    description:"Draw a native editable wall or fence from world XYZ controls in metres, extend an existing road/wall, move one road control including elevation, change a road segment's width, or erase portions along a world-space brush path. Indices start at zero. Inspect controls with previs_terrain_inspect. For a new road use previs_draw_road. Each committed edit is one undo step.",
    inputSchema:NativeConstructionRequest, annotations:write,
  }, args => scoped("construction.edit",args));
  server.registerTool("previs_cancel_terrain", {
    description:"Cancel a pending native terrain or construction calculation using its original projectId and commandId. Use Undo after it has committed.",
    inputSchema:TerrainCancelRequest, annotations:write,
  }, args => scoped("brush.cancel",args));
}
