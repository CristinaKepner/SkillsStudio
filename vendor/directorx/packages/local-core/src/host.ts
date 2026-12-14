import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LocalGateway } from "@dx/gateway";
import { DxError } from "@dx/contracts";
import { Core } from "./core";
import type { ConfirmCharacterShape } from "./character-shape-consent";
import { TerrainEditService } from "./terrain-service";
import { Executor } from "./executor";
import { newTokens, serveRpc, type RpcServerHandle, type RpcTokens, type RpcExtension } from "./rpc";
import { runtimeDir, type RuntimeInfo } from "./runtime-info";

/**
 * One running project: the core (single writer), its executor and its agent socket. The Electron app
 * runs this in a utility process; `dx serve` runs the same thing headless. A small runtime file lets
 * outside agents (`dx mcp`, Claude Code, Codex) find the socket of a project that is open right now.
 */

export interface HostOptions {
  dir: string;
  gateway: LocalGateway;
  create?: { title: string; brief?: string };
  owner?: string;
  tickMs?: number;
  /** Compiled, local worker used by native brushes and agent road commands. */
  terrainWorkerFile?: string;
  /** Write the runtime file for outside agents (default true). */
  advertise?: boolean;
  /** Optional app-owned methods, behind the same authenticated local transport. */
  rpcExtension?: RpcExtension;
  confirmCharacterShape?: ConfirmCharacterShape;
  studioFocus?: () => import("./director-stage-access").DirectorStageFocus | undefined;
}

export class CoreHost {
  private constructor(
    readonly core: Core,
    readonly executor: Executor,
    readonly terrainEdits: TerrainEditService | undefined,
    readonly rpc: RpcServerHandle,
    readonly tokens: RpcTokens,
    private readonly runtimeFile: string | null,
  ) {}

  static async start(opts: HostOptions): Promise<CoreHost> {
    const core = opts.create ? Core.create(opts.dir, { gateway: opts.gateway, owner: opts.owner, ...opts.create }) : Core.open(opts.dir, { gateway: opts.gateway, owner: opts.owner });
    const executor = new Executor(core, { tickMs: opts.tickMs, owner: opts.owner });
    const tokens = newTokens();
    const socketName = `dx-${core.projectId.slice(0, 8)}-${process.pid}`;
    const socketPath = process.platform === "win32" ? "\\\\.\\pipe\\" + socketName : join(tmpdir(), `${socketName}.sock`);
    const terrainEdits = opts.terrainWorkerFile ? new TerrainEditService(core, {
      workerFile: opts.terrainWorkerFile, isCurrent: () => !core.closed,
    }) : undefined;
    const rpc = await serveRpc(core, socketPath, tokens, async (current, actor, method, params) => {
      if (["road.draw", "road.presets", "terrain.brush", "terrain.catalog", "terrain.inspect", "construction.edit", "brush.cancel"].includes(method)) {
        if (!terrainEdits) throw new DxError("runtime.unavailable", { reason: "terrain-worker-unavailable" });
        return terrainEdits.handle(actor, method, params);
      }
      if (opts.rpcExtension) return opts.rpcExtension(current, actor, method, params);
      if (/^(reference|replan|alignment|cinemap|surface)\./.test(method))
        throw new DxError("runtime.unavailable", { reason: "open-project-in-desktop", method });
      if (method === "stage.media.pick") throw new DxError("runtime.unavailable", { reason: "open-project-in-desktop", method });
      if (method === "stage.view") throw new DxError("runtime.unavailable", { reason: "desktop-viewport-required" });
      throw new DxError("input.invalid", { reason: "unknown-method", method });
    }, opts.confirmCharacterShape, opts.studioFocus).catch((error: unknown) => {
      core.close();
      throw error;
    });
    executor.start();
    let runtimeFile: string | null = null;
    if (opts.advertise !== false) {
      mkdirSync(runtimeDir(), { recursive: true, mode: 0o700 });
      chmodSync(runtimeDir(), 0o700);
      runtimeFile = join(runtimeDir(), `${core.projectId}.json`);
      const info: RuntimeInfo = {
        projectId: core.projectId,
        projectDir: core.dir,
        title: core.view().title,
        socketPath,
        integrationToken: tokens.integration,
        directorToken: tokens.director,
        pid: process.pid,
        startedAt: new Date().toISOString(),
      };
      // The tokens are never readable by anyone else, not even between create and chmod.
      writeFileSync(runtimeFile, JSON.stringify(info, null, 2), { mode: 0o600 });
      chmodSync(runtimeFile, 0o600);
    }
    return new CoreHost(core, executor, terrainEdits, rpc, tokens, runtimeFile);
  }

  get socketPath(): string {
    return this.rpc.socketPath;
  }

  async stop(): Promise<void> {
    await this.terrainEdits?.close();
    await this.executor.stop();
    await this.rpc.close();
    if (this.runtimeFile) rmSync(this.runtimeFile, { force: true });
    this.core.close();
  }
}

export { listRuntimes, runtimeDir, type RuntimeInfo } from "./runtime-info";
