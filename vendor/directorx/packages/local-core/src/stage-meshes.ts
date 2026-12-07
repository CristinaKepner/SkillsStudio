import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DxError } from "@dx/contracts";
import { isStageMeshHash, STAGE_MESH_MAX_BYTES, validateStageMesh, type StageMeshAsset, type StageMeshData } from "@dx/previs";

/** Project-owned geometry is immutable and deduplicated, separate from image/video/audio assets. */
export class StageMeshStore {
  private readonly verified = new Map<string, { size: number; modified: number; painted: boolean; diagnosticMesh?: WeakRef<StageMeshData> }>();
  constructor(readonly root: string) {}

  path(hash: string): string {
    if (!isStageMeshHash(hash)) throw new DxError("input.invalid", { reason: "invalid-stage-mesh-hash" });
    const hex = hash.slice(7);
    return join(this.root, hex.slice(0, 2), `${hex}.json`);
  }

  /** Prepare in memory so a dry run or a rejected scene edit never creates a geometry file. */
  prepare(mesh: StageMeshData): { hash: string; save: () => void } {
    validateStageMesh(mesh);
    const bytes = Buffer.from(JSON.stringify(mesh));
    if (bytes.length > STAGE_MESH_MAX_BYTES) throw new DxError("input.invalid", { reason: "stage-mesh-too-large" });
    const hash = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
    return { hash, save: () => this.save(hash, bytes) };
  }

  importMesh(mesh: StageMeshData): { hash: string } {
    const prepared = this.prepare(mesh);
    prepared.save();
    return { hash: prepared.hash };
  }

  private save(hash: string, bytes: Buffer): void {
    const target = this.path(hash);
    if (existsSync(target)) { this.read(hash); return; }
    const directory = join(this.root, hash.slice(7, 9));
    mkdirSync(directory, { recursive: true });
    const temporary = join(directory, `${randomUUID()}.incoming`);
    try {
      writeFileSync(temporary, bytes, { flag: "wx" });
      renameSync(temporary, target);
    } finally {
      if (existsSync(temporary)) unlinkSync(temporary);
    }
  }

  importFile(path: string): { hash: string } {
    const stat = statSync(path);
    if (!stat.isFile() || stat.size > STAGE_MESH_MAX_BYTES) throw new DxError("input.invalid", { reason: "stage-mesh-too-large" });
    return this.importMesh(JSON.parse(readFileSync(path, "utf8")) as StageMeshData);
  }

  read(hash: string): StageMeshData {
    const path = this.path(hash);
    const stat = statSync(path, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size > STAGE_MESH_MAX_BYTES) throw new DxError("asset.missing", { reason: "stage-mesh-unavailable", hash });
    const bytes = readFileSync(path);
    if (`sha256:${createHash("sha256").update(bytes).digest("hex")}` !== hash)
      throw new DxError("input.invalid", { reason: "stage-mesh-hash-mismatch", hash });
    let mesh: unknown;
    try { mesh = JSON.parse(bytes.toString("utf8")); validateStageMesh(mesh); }
    catch { throw new DxError("input.invalid", { reason: "invalid-stage-mesh", hash }); }
    this.verified.set(hash, { size: stat.size, modified: stat.mtimeMs, painted: !!(mesh as StageMeshData).terrainPaint });
    return mesh as StageMeshData;
  }

  /** Older descriptors may carry paint only in the immutable geometry. */
  isTerrainPainted(hash: string): boolean {
    return this.verified.get(hash)?.painted ?? !!this.read(hash).terrainPaint;
  }

  /** Revalidate only changed files while applying ordinary transforms and undoable scene edits. */
  verify(hash: string): void {
    const stat = statSync(this.path(hash), { throwIfNoEntry: false });
    const cached = this.verified.get(hash);
    if (stat?.isFile() && cached?.size === stat.size && cached.modified === stat.mtimeMs) return;
    this.read(hash);
  }

  /** Load only collision candidates. Keep them alive for this query and reuse them across queries while memory permits. */
  forDiagnostics(assets: readonly StageMeshAsset[], options: { allowMissing?: boolean } = {}): Pick<ReadonlyMap<string, StageMeshData>, "get"> {
    const hashes = new Map(assets.map(asset => [asset.id, asset.hash]));
    const loaded = new Map<string, StageMeshData>();
    const missing = new Set<string>();
    return {
      get: (id: string) => {
        const hash = hashes.get(id);
        if (!hash || missing.has(hash)) return undefined;
        let mesh = loaded.get(hash);
        if (mesh) return mesh;
        mesh = this.verified.get(hash)?.diagnosticMesh?.deref();
        try {
          if (mesh) this.verify(hash);
          else mesh = this.read(hash);
        } catch (error) {
          if (!options.allowMissing || !(error instanceof DxError) || error.failure.code !== "asset.missing") throw error;
          missing.add(hash);
          return undefined;
        }
        this.verified.get(hash)!.diagnosticMesh = new WeakRef(mesh);
        loaded.set(hash, mesh);
        return mesh;
      },
    };
  }
}
