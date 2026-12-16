import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";

const saved = { ...process.env };
afterEach(() => { process.env = { ...saved }; vi.unstubAllGlobals(); vi.resetModules(); });

async function load(preview: string, served: Record<string, unknown>) {
  const cache = mkdtempSync(join(tmpdir(), "dx-links-"));
  delete process.env.DIRECTORX_OSS_ACCESS_KEY_ID; delete process.env.DIRECTORX_OSS_ACCESS_KEY_SECRET;
  process.env.DX_STUDIO_ASSET_CACHE = cache;
  process.env.DX_STUDIO_PREVIEW_URL = preview;
  const asked: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    asked.push(url);
    expect((init?.headers as Record<string, string> | undefined)?.Authorization).toBeUndefined();
    const body = served[url];
    if (body === undefined) return new Response("no", { status: 404 });
    const bytes = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
    return new Response(new Uint8Array(bytes), { headers: { "content-length": String(bytes.length) } });
  });
  const mod = await import("../src/oss-content");
  return { ...mod, asked, done: () => rmSync(cache, { recursive: true, force: true }) };
}

test("without credentials a release file arrives through the preview manifest's links and is still checked", async () => {
  if (process.platform === "darwin") return; // the keychain lookup is tried first there
  const data = Buffer.from("scene bytes");
  const sha256 = createHash("sha256").update(data).digest("hex");
  const { readPinnedOssFile, release, asked, done } = await load("https://pv.example/manifest.json?sig=1", {
    "https://pv.example/manifest.json?sig=1": { kind: "sslab.previews/1", files: { ["directorx/cinemap-8cf146fc4a-v1.json"]: "https://pv.example/links?sig=2" } },
    "https://pv.example/links?sig=2": { kind: "directorx.cinemap-links/1", release: "8cf146fc4a-v1", files: { ["blobs/" + sha256 + ".glb"]: "https://pv.example/blob?sig=3", "blobs/bad.glb": "https://pv.example/bad?sig=4" } },
    "https://pv.example/blob?sig=3": data,
    "https://pv.example/bad?sig=4": "other bytes",
  });
  try {
    expect(release).toBe("8cf146fc4a-v1");
    expect(await readPinnedOssFile({ file: "blobs/" + sha256 + ".glb", sha256, bytes: data.length })).toEqual(data);
    await expect(readPinnedOssFile({ file: "blobs/bad.glb", sha256: "a".repeat(64), bytes: 11 })).rejects.toThrow(/checksum/);
    await expect(readPinnedOssFile({ file: "blobs/missing.glb", sha256: "0".repeat(64), bytes: 3 })).rejects.toThrow(/not published/);
    expect(asked.filter(url => url.includes("manifest.json"))).toHaveLength(1);
  } finally { done(); }
});

test("without credentials or a preview address the stage asks for read access", async () => {
  if (process.platform === "darwin") return;
  const { readPinnedOssFile, done } = await load("", {});
  try { await expect(readPinnedOssFile({ file: "index.json", sha256: "1".repeat(64), bytes: 3 })).rejects.toThrow(/read credentials/); }
  finally { done(); }
});
