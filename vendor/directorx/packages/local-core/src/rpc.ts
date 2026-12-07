import { randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, existsSync, rmSync } from "node:fs";
import { createConnection, createServer, type Server, type Socket } from "node:net";
import { DxError, newId, toFailure, type ActorContext, type ActorKind, type CommandResult, type ProjectionUpdate } from "@dx/contracts";
import type { DirectorStageFocus } from "./director-stage-access";
import type { Core } from "./core";
import { CharacterShapeConsent, type ConfirmCharacterShape } from "./character-shape-consent";

/**
 * The core's local RPC: newline-delimited JSON-RPC 2.0 over a Unix socket (mode 0600) or a Windows named pipe. The MCP server and
 * the dx CLI connect here. The first message must be `hello` with a token; the token decides the actor
 * kind (director or integration), so a payload can never claim to be the person: the transport
 * supplies actor ID, role and session. The person's channel is Electron's private MessagePort.
 */

export interface RpcTokens {
  director: string;
  integration: string;
}

export function newTokens(): RpcTokens {
  return { director: randomBytes(24).toString("hex"), integration: randomBytes(24).toString("hex") };
}

interface Req {
  jsonrpc: "2.0";
  id?: number | string;
  method: string;
  params?: Record<string, unknown>;
}

export interface RpcServerHandle {
  server: Server;
  socketPath: string;
  issueDirectorTurn(turnId: string, focus?: DirectorStageFocus): string;
  revokeDirectorTurn(token: string): void;
  revokeStudioTurns(): void;
  close(): Promise<void>;
}

/** Methods an agent connection may call. */
export type RpcExtension = (core: Core, actor: ActorContext, method: string, params: Record<string, unknown>) => Promise<unknown>;
export async function handleRpc(core: Core, actor: ActorContext, method: string, params: Record<string, unknown>, extension?: RpcExtension): Promise<unknown> {
  switch (method) {
    case "dispatch":
      return core.dispatch(params["command"], actor);
    case "read":
      return core.readForClient(params["query"] as Parameters<Core["read"]>[0]);
    case "approval.request":
      return core.requestApproval(
        String(params["quoteId"]),
        actor,
        String(params["reason"] ?? ""),
        typeof params["workItemId"] === "string" ? params["workItemId"] : undefined,
      );
    case "info":
      return { projectId: core.projectId, actor: actor.kind, protocol: "directorx/1" };
    default:
      if (extension) return extension(core, actor, method, params);
      throw new DxError("input.invalid", { reason: "unknown-method", method });
  }
}

export function serveRpc(core: Core, socketPath: string, tokens: RpcTokens, extension?: RpcExtension, confirmShape?: ConfirmCharacterShape, studioFocus?: () => DirectorStageFocus | undefined): Promise<RpcServerHandle> {
  const isUnixSocket = process.platform !== "win32";
  if (isUnixSocket && existsSync(socketPath)) rmSync(socketPath, { force: true });
  const sockets = new Set<Socket>();
  const turns = new Map<string, { turnId: string; sessionId: string; sockets: Set<Socket>; actors: Set<ActorContext>; shapeConsent?: CharacterShapeConsent }>();
  const studioLeases = new Map<string, ReturnType<typeof setTimeout>>();
  function issueDirectorTurn(turnId: string, focus?: DirectorStageFocus): string {
    const token = randomBytes(24).toString("hex"), sessionId = newId();
    if (focus) core.bindDirectorFocus(sessionId, focus);
    turns.set(token, { turnId, sessionId, sockets: new Set(), actors: new Set(),
      shapeConsent: focus && confirmShape ? new CharacterShapeConsent(confirmShape) : undefined });
    return token;
  }
  function revokeDirectorTurn(token: string): void {
    const turn = turns.get(token);
    if (!turn) return;
    turns.delete(token);
    const timer = studioLeases.get(token);
    if (timer) clearTimeout(timer);
    studioLeases.delete(token);
    turn.shapeConsent?.close();
    core.releaseDirectorSession(turn.sessionId, turn.actors);
    for (const sock of turn.sockets) sock.destroy();
  }
  const server = createServer((sock) => {
    sockets.add(sock);
    sock.setEncoding("utf8");
    let actor: ActorContext | null = null;
    let turnToken: string | undefined;
    let lease: string | undefined;
    let buf = "";
    let unsubscribe: (() => void) | null = null;
    const send = (obj: unknown) => sock.write(JSON.stringify(obj) + "\n");
    sock.on("data", (chunk: string) => {
      buf += chunk;
      if (buf.length > 8 << 20) {
        sock.destroy();
        return;
      }
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, nl);
        buf = buf.slice(nl + 1);
        if (!line.trim()) continue;
        void (async () => {
          let req: Req;
          try {
            req = JSON.parse(line) as Req;
          } catch {
            return send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "parse error" } });
          }
          try {
            if (req.method === "hello") {
              if (actor) throw new DxError("permission.denied", { reason: "already-authenticated" });
              const token = String(req.params?.["token"] ?? "");
              const turn = turns.get(token);
              const kind = turn ? "director" : matchToken(token, tokens);
              if (!kind) throw new DxError("auth.required", { reason: "bad-token" });
              actor = { kind, id: String(req.params?.["client"] ?? kind).slice(0, 80), sessionId: newId(), turnId: req.params?.["turnId"] ? String(req.params["turnId"]) : undefined };
              if (turn) {
                actor.sessionId = turn.sessionId;
                actor.turnId = turn.turnId;
                turn.actors.add(actor);
                turn.sockets.add(sock);
                turnToken = token;
              }
              return send({ jsonrpc: "2.0", id: req.id, result: { projectId: core.projectId, actor: kind } });
            }
            if (!actor) throw new DxError("auth.required", { reason: "hello-first" });
            if (req.method === "studio.begin") {
              const requested = req.params?.turnId;
              if (!studioFocus || actor.kind !== "integration" || lease)
                throw new DxError("permission.denied", { reason: "studio-bootstrap-denied" });
              if (typeof requested !== "string" || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(requested))
                throw new DxError("input.invalid", { reason: "studio-turn-id" });
              const focus = studioFocus();
              if (!focus) throw new DxError("runtime.unavailable", { reason: "studio-scene-not-ready" });
              lease = issueDirectorTurn(requested, focus);
              const issued = lease;
              const timer = setTimeout(() => revokeDirectorTurn(issued), 2 * 60 * 60 * 1000);
              timer.unref();
              studioLeases.set(issued, timer);
              return send({ jsonrpc: "2.0", id: req.id, result: { token: lease, focus } });
            }
            if (req.method === "subscribe") {
              unsubscribe?.();
              unsubscribe = core.subscribe((u: ProjectionUpdate) => send({ jsonrpc: "2.0", method: "update", params: { cursor: u.cursor, reason: u.reason } }));
              return send({ jsonrpc: "2.0", id: req.id, result: { ok: true } });
            }
            const consent = turnToken && turns.get(turnToken)?.shapeConsent;
            const result = req.method === "dispatch" && consent
              ? await consent.dispatch(core, actor, req.params?.command)
              : await handleRpc(core, actor, req.method, req.params ?? {}, extension);
            send({ jsonrpc: "2.0", id: req.id, result });
          } catch (err) {
            send({ jsonrpc: "2.0", id: req.id, error: { code: -32000, message: "failure", data: toFailure(err) } });
          }
        })();
      }
    });
    sock.on("close", () => {
      unsubscribe?.();
      sockets.delete(sock);
      if (lease) revokeDirectorTurn(lease);
      if (turnToken) turns.get(turnToken)?.sockets.delete(sock);
    });
    sock.on("error", () => sock.destroy());
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(socketPath, () => {
      if (isUnixSocket) {
        try {
          chmodSync(socketPath, 0o600);
        } catch {
          /* best effort */
        }
      }
      resolve({
        server,
        socketPath,
        issueDirectorTurn,
        revokeDirectorTurn,
        revokeStudioTurns: () => { for (const token of studioLeases.keys()) revokeDirectorTurn(token); },
        close: () =>
          new Promise<void>((done) => {
            for (const token of turns.keys()) revokeDirectorTurn(token);
            for (const s of sockets) s.destroy();
            server.close(() => {
              if (isUnixSocket) rmSync(socketPath, { force: true });
              done();
            });
          }),
      });
    });
  });
}

function matchToken(token: string, tokens: RpcTokens): ActorKind | null {
  const eq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
  if (eq(token, tokens.director)) return "director";
  if (eq(token, tokens.integration)) return "integration";
  return null;
}

/** A client for the socket (used by the MCP server and the dx CLI). */
export class CoreClient {
  private sock: Socket | null = null;
  private seq = 0;
  private buf = "";
  private readonly waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();
  onUpdate: ((u: { cursor: number; reason: string }) => void) | null = null;

  static async connect(socketPath: string, token: string, client: string, turnId?: string): Promise<CoreClient> {
    const c = new CoreClient();
    await c.open(socketPath);
    try { await c.call("hello", { token, client, ...(turnId ? { turnId } : {}) }); }
    catch (error) { c.close(); throw error; }
    return c;
  }

  private open(socketPath: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const sock = createConnection(socketPath);
      sock.setEncoding("utf8");
      sock.once("connect", () => resolve());
      sock.once("error", (err) => reject(new DxError("runtime.unavailable", { reason: "core-not-running", message: err.message })));
      sock.on("data", (chunk: string) => this.onData(chunk));
      sock.on("close", () => {
        // Closed (the project closed, or another opened): every call from now on fails at once instead of waiting.
        this.sock = null;
        for (const w of this.waiting.values()) w.reject(new DxError("runtime.unavailable", { reason: "core-closed" }));
        this.waiting.clear();
      });
      this.sock = sock;
    });
  }

  private onData(chunk: string): void {
    this.buf += chunk;
    let nl: number;
    while ((nl = this.buf.indexOf("\n")) >= 0) {
      const line = this.buf.slice(0, nl);
      this.buf = this.buf.slice(nl + 1);
      if (!line.trim()) continue;
      const msg = JSON.parse(line) as { id?: number; result?: unknown; error?: { data?: unknown; message?: string }; method?: string; params?: unknown };
      if (msg.method === "update") {
        this.onUpdate?.(msg.params as { cursor: number; reason: string });
        continue;
      }
      const w = msg.id !== undefined ? this.waiting.get(msg.id) : undefined;
      if (!w) continue;
      this.waiting.delete(msg.id!);
      if (msg.error) w.reject(msg.error.data ?? new Error(msg.error.message ?? "rpc error"));
      else w.resolve(msg.result);
    }
  }

  call<T = unknown>(method: string, params: Record<string, unknown> = {}): Promise<T> {
    if (!this.sock) return Promise.reject(new DxError("runtime.unavailable", { reason: "not-connected" }));
    const id = ++this.seq;
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.sock!.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    });
  }

  dispatch(command: unknown): Promise<CommandResult> {
    return this.call<CommandResult>("dispatch", { command });
  }

  read<T = unknown>(query: Record<string, unknown>): Promise<T> {
    return this.call<T>("read", { query });
  }

  close(): void {
    this.sock?.end();
    this.sock = null;
  }
}
