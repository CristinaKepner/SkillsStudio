/**
 * Canonical JSON: object keys sorted, no whitespace, `undefined` dropped, non-finite numbers refused.
 * Every hash in the system (semantic input hash, plan fingerprint, event hash) is taken over this form,
 * so the same logical value hashes the same on every machine and every replay.
 */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(normalize(value));
}

function normalize(v: unknown): unknown {
  if (v === null) return null;
  if (Array.isArray(v)) return v.map((x) => (x === undefined ? null : normalize(x)));
  switch (typeof v) {
    case "number":
      if (!Number.isFinite(v)) throw new TypeError("non-finite number in canonical JSON");
      return Object.is(v, -0) ? 0 : v;
    case "string":
    case "boolean":
      return v;
    case "object": {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v as object).sort()) {
        const x = (v as Record<string, unknown>)[k];
        if (x !== undefined) out[k] = normalize(x);
      }
      return out;
    }
    default:
      throw new TypeError(`cannot canonicalize ${typeof v}`);
  }
}
