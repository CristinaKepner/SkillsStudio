import { randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { PROTOCOL } from "@dx/contracts";
import { LocalGateway, MemoryCredentials } from "@dx/gateway";
import type { StageDocument } from "@dx/previs";
import { Core } from "../src/core";
import { CoreClient, newTokens, serveRpc } from "../src/rpc";

it("issues one scene-bound director lease per Studio control socket and revokes it on disconnect", async () => {
  const dir = mkdtempSync(join(tmpdir(), "studio-lease-"));
  const core = Core.create(dir, { title: "Test stage", gateway: new LocalGateway(new MemoryCredentials()) });
  const view = core.view();
  const nodeId = randomUUID(), turnId = randomUUID(), tokens = newTokens();
  const added = await core.dispatch({
    protocol: PROTOCOL, commandId: randomUUID(), projectId: view.projectId, branchId: view.branchId,
    expectedHead: view.head, operation: "node.add", payload: { nodeId, sceneId: null, nodeType: "scene.program", version: "1.0.0", parameters: {}, upstreamIds: [] },
  }, {kind:"person",id:"editor",sessionId:randomUUID()});
  expect(added.ok).toBe(true);
  const result = core.read({kind:"previs.read",nodeId}) as { document: StageDocument };
  const focus = {projectId:view.projectId,branchId:core.view().branchId,nodeId,sceneId:result.document.scenes[0]!.sceneId};
  const addr = process.platform === "win32" ? "\\\\.\\pipe\\dx-" + turnId : join(tmpdir(),"dx-"+turnId+".sock");
  const server = await serveRpc(core, addr, tokens, undefined, undefined, () => focus);
  const control = await CoreClient.connect(addr,tokens.integration,"studio");
  try {
    const lease = await control.call<{token:string;focus:typeof focus}>("studio.begin", {turnId,focus:{sceneId:randomUUID(),allowPropModeling:true}});
    expect(lease.focus).toEqual(focus);
    const editor = await CoreClient.connect(addr,lease.token,"director");
    expect(await editor.call("info")).toMatchObject({actor:"director",projectId:view.projectId});
    await expect(editor.call("studio.begin",{turnId})).rejects.toMatchObject({code:"permission.denied"});
    await expect(control.call("studio.begin",{turnId})).rejects.toMatchObject({code:"permission.denied"});
    control.close();
    await expect.poll(async () => {
      try { await editor.call("info"); return false; } catch { return true; }
    }).toBe(true);
    await expect(CoreClient.connect(addr,lease.token,"replay")).rejects.toMatchObject({code:"auth.required"});
    editor.close();
  } finally { control.close(); await server.close(); core.close(); rmSync(dir,{force:true,recursive:true}); }
});
