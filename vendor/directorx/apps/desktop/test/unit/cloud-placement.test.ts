import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { expect, test } from "vitest";
import { Core } from "@dx/local-core";
import { LocalGateway, MemoryCredentials } from "@dx/gateway";
import { PROTOCOL, type ActorContext } from "@dx/contracts";
import type { StageDocument, StageMeshData } from "@dx/previs";
import { decodeCloudMesh, placeCloudAsset } from "../../src/main/cinemap/cloud-placement";
import type { CloudEntry } from "../../src/main/cinemap/cloud-store";

const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const mesh: StageMeshData = {
  format: "moss.stage-mesh/1", positions: [-0.5,-0.5,-0.5, 0.5,0.5,0.5, 0.5,-0.5,0], indices: [0,1,2],
  groups: [{ start: 0, count: 3, materialIndex: 0 }],
  materials: [{ name: "Stone", color: [0.5,0.5,0.5], metalness: 0, roughness: 1, opacity: 1, clearcoat: 0, clearcoatRoughness: 1 }],
};
const raw = Buffer.from(JSON.stringify(mesh)), bytes = gzipSync(raw);
const entry: CloudEntry = { id: "terrain:test", name: "Stone", kind: "terrain", category: "Terrain", sha256: hash(bytes),
  file: "blobs/" + hash(bytes) + ".json.gz", bytes: bytes.length, meshSha256: hash(raw), sizeMeters: [2, 4, 6] };
const person: ActorContext = { kind: "person", id: "local", sessionId: "test-person" };
const director: ActorContext = { kind: "director", id: "director", sessionId: "test-director" };

test("a catalog object uses one undo step, deduplicates geometry, respects focus and survives an offline reopen", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dx-place-test-"));
  const gateway = new LocalGateway(new MemoryCredentials());
  let core = Core.create(dir, { gateway, title: "Placement test" });
  const nodeId = randomUUID();
  const scene = () => (core.view().nodes.find(n => n.id === nodeId)!.params.document as StageDocument).scenes[0]!;
  const command = (operation: string, payload: Record<string, unknown>) => core.dispatch({
    protocol: PROTOCOL, commandId: randomUUID(), projectId: core.projectId, expectedHead: core.view().head, branchId: core.view().branchId, operation, payload,
  }, person);
  try {
    expect((await command("node.add", { nodeId, sceneId: null, nodeType: "scene.program", version: "1.0.0", parameters: {}, upstreamIds: [] })).ok).toBe(true);
    const scope = () => ({ commandId: randomUUID(), projectId: core.projectId, branchId: core.view().branchId, expectedHead: core.view().head, nodeId,
      sceneId: scene().sceneId, expectedSceneRevision: scene().revision, assetId: entry.id, position: [3, 0, 2] });
    const first = scope();
    core.bindDirectorFocus(director.sessionId, first);
    const fetchAsset = async () => ({ entry, bytes });
    await expect(placeCloudAsset(core, { ...first, sceneId: "another-scene" }, director, () => true, fetchAsset)).rejects.toThrow();
    const [a, b] = await Promise.all([0,1].map(() => placeCloudAsset(core, first, director, () => true, fetchAsset)));
    expect(a).toEqual(b);
    expect(scene().objects.filter(o => o.id === a!.objectId)).toHaveLength(1);
    expect(scene().objects.find(o => o.id === a!.objectId)?.transform.position).toEqual([3,2,2]);
    await expect(placeCloudAsset(core, { ...first, position: [6,0,0] }, director, () => true, fetchAsset)).rejects.toThrow();
    await expect(placeCloudAsset(core, { ...first, commandId: randomUUID() }, director, () => true, fetchAsset)).rejects.toThrow();
    const c = await placeCloudAsset(core, scope(), director, () => true, fetchAsset);
    const assetId = scene().objects.find(o => o.id === c.objectId)!.assetId;
    expect(scene().objects.filter(o => o.assetId === assetId)).toHaveLength(2);
    expect(scene().meshAssets!.filter(m => m.id === assetId)).toHaveLength(1);
    expect((await command("head.move", { checkpointId: core.view().history.undoTo })).ok).toBe(true);
    expect(scene().objects.some(o => o.id === c.objectId)).toBe(false);
    expect((await command("head.move", { checkpointId: core.view().history.redoTo })).ok).toBe(true);
    core.close();
    core = Core.open(dir, { gateway });
    expect(scene().objects.some(o => o.id === c.objectId)).toBe(true);
    const stored = scene().meshAssets!.find(m => m.id === assetId)!;
    expect(core.stageMeshes.read(stored.hash)).toEqual(mesh);
    const replay = await placeCloudAsset(core, first, person, () => true, async () => { throw Error("offline"); });
    expect(replay).toEqual(a);
  } finally { core.close(); rmSync(dir, { recursive: true, force: true }); }
});

test("the decoder checks payload hashes and rejects GLBs that reference outside files", async () => {
  await expect(decodeCloudMesh(entry, Buffer.from("wrong"))).rejects.toThrow("cloud-asset-hash");
  const json = Buffer.from(JSON.stringify({ buffers: [{ uri: "https://example.invalid/not-allowed" }] }));
  const glb = Buffer.alloc(20 + json.length);
  glb.write("glTF"); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(json.length, 12); glb.write("JSON", 16); json.copy(glb, 20);
  await expect(decodeCloudMesh({ ...entry, kind: "model", bytes: glb.length, sha256: hash(glb) }, glb)).rejects.toThrow("cloud-glb-external");
});
