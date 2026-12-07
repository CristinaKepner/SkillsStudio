import { z } from "zod";
import { newId } from "./ids";

/**
 * Typed failures. The UI decides by `code`, never by English text;
 * `messageKey` resolves to Chinese and English copy in the renderer. `details` is a bounded, safe
 * payload: never tokens, raw prompts, stack traces or URLs with credentials.
 */
export const FAILURE_CODES = [
  "state.stale",
  "idempotency.conflict",
  "permission.denied",
  "input.invalid",
  "graph.invalid",
  "lock.protected",
  "scope.invalid",
  "quote.expired",
  "budget.cap",
  "credentials.missing",
  "vendor.busy",
  "vendor.refused",
  "vendor.failed",
  "output.empty",
  "job.uncertain",
  "asset.missing",
  "storage.full",
  "auth.required",
  "not.found",
  "runtime.unavailable",
  "system",
] as const;
export type FailureCode = (typeof FAILURE_CODES)[number];

export const Failure = z.strictObject({
  code: z.string().min(1).max(4096),
  messageKey: z.string().min(1).max(4096),
  retryable: z.boolean(),
  actionKeys: z.array(z.string().min(1).max(4096)).max(8),
  correlationId: z.uuid(),
  details: z.record(z.string(), z.unknown()).refine((d) => Object.keys(d).length <= 16, "at most 16 details"),
});
export type Failure = z.infer<typeof Failure>;

const RETRYABLE: ReadonlySet<FailureCode> = new Set(["vendor.busy", "job.uncertain", "storage.full", "system"]);

/** Thrown inside the core; crosses every boundary as its `failure`. */
export class DxError extends Error {
  readonly failure: Failure;
  constructor(code: FailureCode, details: Record<string, unknown> = {}, actionKeys: string[] = [], message?: string) {
    super(message ?? `${code}${Object.keys(details).length ? " " + JSON.stringify(details) : ""}`);
    this.name = "DxError";
    this.failure = {
      code,
      messageKey: `error.${code}`,
      retryable: RETRYABLE.has(code),
      actionKeys,
      correlationId: newId(),
      details: boundDetails(details),
    };
  }
}

export function toFailure(err: unknown): Failure {
  if (err instanceof DxError) return err.failure;
  if (isFailure(err)) return err;
  return new DxError("system", { reason: err instanceof Error ? err.message.slice(0, 300) : String(err).slice(0, 300) }).failure;
}

export function isFailure(v: unknown): v is Failure {
  return Failure.safeParse(v).success;
}

function boundDetails(d: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d).slice(0, 16)) {
    out[k] = typeof v === "string" ? v.slice(0, 500) : v;
  }
  return out;
}
