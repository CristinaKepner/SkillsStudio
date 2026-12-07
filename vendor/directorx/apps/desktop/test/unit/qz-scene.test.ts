import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PNG } from "pngjs";
import { expect, test } from "vitest";
import { StageMeshStore } from "@dx/local-core";
import { prepareQzScene } from "../../src/main/cinemap/qz-scene";

function roomGlb() {
  const pixel = Buffer.from([21, 65, 89, 255]);
  const png = PNG.sync.write(Object.assign(new PNG({ width: 1, height: 1 }), { data: pixel }));
  const pad = (n: number) => (n + 3) & ~3;
  const vertices = Float32Array.of(0, 0, 0, 2, 0, 0, 0, 2, 0);
  const uv = Float32Array.of(0, 0, 1, 0, 0, 1);
  const colors = Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]);
  const bin = Buffer.concat([
    Buffer.from(vertices.buffer),
    Buffer.from(uv.buffer),
    colors,
    png,
    Buffer.alloc(pad(png.byteLength) - png.byteLength),
  ]);
  const doc = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { name: "ward", children: [1, 2] },
      { name: "001_bed", mesh: 0 },
      { name: "002_bed", mesh: 0, translation: [5, 0, 0] },
    ],
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 36 },
      { buffer: 0, byteOffset: 36, byteLength: 24 },
      { buffer: 0, byteOffset: 60, byteLength: 9 },
      { buffer: 0, byteOffset: 72, byteLength: pad(png.byteLength) },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0, 0, 0], max: [2, 2, 0] },
      { bufferView: 1, componentType: 5126, count: 3, type: "VEC2" },
      { bufferView: 2, componentType: 5121, count: 3, type: "VEC3", normalized: true },
    ],
    images: [{ bufferView: 3, mimeType: "image/png" }],
    textures: [{ source: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1, COLOR_0: 2 }, material: 0 }] }],
  };
  const json = Buffer.from(JSON.stringify(doc)),
    jsonLength = pad(json.length);
  const glb = Buffer.alloc(28 + jsonLength + bin.length, 0x20);
  glb.write("glTF", 0);
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(jsonLength, 12);
  glb.write("JSON", 16);
  json.copy(glb, 20);
  glb.writeUInt32LE(bin.length, 20 + jsonLength);
  glb.write("BIN\0", 24 + jsonLength);
  bin.copy(glb, 28 + jsonLength);
  return { glb, pixel };
}

test("archived room imports distinct furniture with shared textured geometry, authored color and world placement", async () => {
  const dir = mkdtempSync(join(tmpdir(), "dx-qz-room-"));
  try {
    const { glb, pixel } = roomGlb();
    const { scene } = await prepareQzScene(
      glb,
      { templateId: "ward", sceneId: "review", geometryRoot: dir },
      { id: "ward", name: "Ward", scope: "", description: "" },
      () => {},
    );
    expect(scene.objects.map((o) => o.name)).toEqual(["001_bed", "002_bed"]);
    expect(scene.objects.map((o) => o.transform.position)).toEqual([
      [1, 1, 0],
      [6, 1, 0],
    ]);
    expect(scene.meshAssets).toHaveLength(1);
    const mesh = new StageMeshStore(dir).read(scene.meshAssets![0]!.hash);
    expect(mesh.uvs).toEqual([0, 0, 1, 0, 0, 1]);
    expect(Buffer.from(mesh.vertexColors!, "base64")).toEqual(Buffer.from([255, 0, 0, 0, 255, 0, 0, 0, 255]));
    expect(mesh.diffuseMaps?.[0]?.rgba).toBe(pixel.toString("base64"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
