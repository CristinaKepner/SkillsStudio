import { z } from "zod";
import { PROTOCOL } from "./ids";
import type { Failure } from "./errors";

/**
 * Who acted. The transport assigns the actor (Electron main for the person, the MCP socket for
 * agents); a payload never confers authority.
 */
export const ACTOR_KINDS = ["person", "director", "engine", "gateway", "integration", "evaluation"] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

export interface ActorContext {
  kind: ActorKind;
  /** Stable per actor: the local person, a Director turn's runtime, an outside MCP client. */
  id: string;
  /** Per connection; ties a command to the session that sent it. */
  sessionId: string;
  /** For the Director: the turn whose tools sent the command. */
  turnId?: string;
}

/** The command envelope, exactly as the contract's Command schema (payloads in operations.ts). */
export const CommandEnvelope = z.strictObject({
  protocol: z.literal(PROTOCOL),
  commandId: z.uuid(),
  projectId: z.uuid(),
  branchId: z.uuid().nullable(),
  expectedHead: z.uuid().nullable(),
  operation: z.string().min(1),
  payload: z.record(z.string(), z.unknown()),
});
export type Command<P = Record<string, unknown>> = Omit<z.infer<typeof CommandEnvelope>, "payload"> & { payload: P };

export const LANES = ["content", "control", "operational"] as const;
export type Lane = (typeof LANES)[number];

/** The contract's EventEnvelope, plus the local store's event hash. */
export interface EventEnvelope<T extends string = string, P = Record<string, unknown>> {
  id: string;
  sequence: number;
  projectId: string;
  branchId: string | null;
  lane: Lane;
  parentEventId: string | null;
  causalHead: string | null;
  commandId: string;
  actor: ActorKind;
  type: T;
  schemaVersion: 1;
  reducerVersion: string;
  recordedAt: string;
  payload: P;
}

export interface CommandOk<V = unknown> {
  ok: true;
  commandId: string;
  projectId: string;
  branchId: string;
  head: string;
  cursor: number;
  eventIds: string[];
  /** The operation's own return value: a quote for run.estimate, a run for run.start, … */
  value?: V;
}
export interface CommandErr {
  ok: false;
  commandId: string;
  error: Failure;
}
export type CommandResult<V = unknown> = CommandOk<V> | CommandErr;
