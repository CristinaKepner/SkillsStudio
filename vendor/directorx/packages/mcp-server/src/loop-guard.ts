import { newId, type Failure } from "@dx/contracts";

/** Limit identical mutations without changing the meaning of IDs, prompts, or ordered references. */
const WINDOW = 5;
const TRIP_COUNT = 3;

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

export function callFingerprint(tool: string, args: unknown): string {
  return JSON.stringify([tool, canonical(args)]);
}

export class LoopGuardError extends Error {
  readonly failure: Failure;

  constructor(tool: string) {
    super(`loop guard blocked repeated ${tool}`);
    this.name = "LoopGuardError";
    this.failure = {
      code: "input.invalid",
      messageKey: "error.input.invalid",
      retryable: false,
      actionKeys: [],
      correlationId: newId(),
      details: {
        reason: "loop-guard",
        tool,
        hint: "Choose a different tool or substantively change its input; do not retry the same call.",
      },
    };
  }
}

export class LoopGuard {
  private calls: string[] = [];

  check(tool: string, args: unknown, readOnly = false): void {
    const fingerprint = callFingerprint(tool, args);
    const recent = this.calls.slice(-WINDOW);
    // Re-reading changed canvas state or obtaining a fresh quote is not a repeated mutation.
    if (!readOnly && recent.filter((item) => item === fingerprint).length >= TRIP_COUNT) throw new LoopGuardError(tool);
    this.calls.push(fingerprint);
    if (this.calls.length > WINDOW) this.calls.shift();
  }

  reset(): void {
    this.calls = [];
  }
}
