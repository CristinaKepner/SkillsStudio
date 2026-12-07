import { DxError, type FailureCode } from "@dx/contracts";

/** Failures to make a connection at all: the request never left, so it is safe to send again. */
const NEVER_SENT = new Set(["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "ENETDOWN", "UND_ERR_CONNECT_TIMEOUT"]);

/** fetch with a deadline, an abort signal and typed failures. Never leaks the key into an error. */
export async function request(
  url: string,
  init: RequestInit & { timeoutMs?: number; signal?: AbortSignal; vendor: string },
): Promise<Response> {
  const timeout = AbortSignal.timeout(init.timeoutMs ?? 60_000);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
  try {
    return await fetch(url, { ...init, signal });
  } catch (err) {
    if (init.signal?.aborted) throw new DxError("state.stale", { vendor: init.vendor, reason: "cancelled" });
    const timedOut = timeout.aborted;
    // A timeout or a dropped connection may come after the vendor took the request; only a connection never made
    // is marked as never sent (the executor sends a job again only then, or on a busy answer).
    const cause = (err as { cause?: { code?: unknown } } | null)?.cause?.code;
    const unsent = !timedOut && typeof cause === "string" && NEVER_SENT.has(cause);
    throw new DxError(
      "vendor.busy",
      { vendor: init.vendor, reason: timedOut ? "timeout" : "network", ...(unsent ? { unsent: true } : {}), message: err instanceof Error ? err.message : String(err) },
      ["retry"],
    );
  }
}

/** Map an HTTP failure to the contract's codes. */
export async function failureFrom(res: Response, vendor: string): Promise<DxError> {
  let vendorCode = "";
  let message = "";
  try {
    const body = (await res.json()) as { error?: { code?: string; message?: string } | string; message?: string };
    if (typeof body.error === "object" && body.error) {
      vendorCode = body.error.code ?? "";
      message = body.error.message ?? "";
    } else {
      message = typeof body.error === "string" ? body.error : body.message ?? "";
    }
  } catch {
    /* not JSON */
  }
  const details = { vendor, status: res.status, vendorCode, message: message.slice(0, 300) };
  const refused = /sensitive|risk|policy|moderation|copyright|face|privacy|safety|guardrail/i.test(vendorCode + " " + message);
  let code: FailureCode;
  let actions: string[] = [];
  if (refused) code = "vendor.refused";
  else if (res.status === 402) return new DxError("vendor.failed", { ...details, reason: "out-of-credits" }, ["vendor.console"]);
  else if (res.status === 401) (code = "auth.required"), (actions = ["settings.keys"]);
  else if (res.status === 403) (code = "auth.required"), (actions = ["settings.keys", "vendor.console"]);
  else if (res.status === 404) code = "not.found";
  else if (res.status === 429) (code = "vendor.busy"), (actions = ["retry"]);
  else if (res.status >= 500) (code = "vendor.busy"), (actions = ["retry"]);
  else code = "input.invalid";
  return new DxError(code, details, actions);
}

export async function json<T>(res: Response, vendor: string): Promise<T> {
  if (!res.ok) throw await failureFrom(res, vendor);
  return (await res.json()) as T;
}
