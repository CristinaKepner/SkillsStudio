import { ReferenceSetObjectInput } from "@dx/contracts";
import type { ReferenceSetObject } from "@dx/previs";

const vector = { type: "array", items: { type: "number" }, minItems: 3, maxItems: 3 };
const nullable = (schema: object) => ({ anyOf: [schema, { type: "null" }] });
const object = (properties: Record<string, object>) => ({
  type: "object", additionalProperties: false, properties, required: Object.keys(properties),
});
const key = object({
  frame: { type: "integer" }, position: nullable(vector), rotation: nullable(vector),
  scale: nullable(vector), visible: nullable({ type: "boolean" }), ease: nullable({ enum: ["linear", "smooth", "hold"] }),
});
export const setObservationSchema = nullable({ type: "array", items: object({
  key: { type: "string" }, parent: nullable({ type: "string" }), name: { type: "string" },
  kind: { enum: ["box", "sphere", "cylinder", "group"] }, position: nullable(vector),
  rotation: nullable(vector), size: nullable(vector), color: nullable({ type: "string" }),
  visible: nullable({ type: "boolean" }), keys: { type: "array", items: key },
}) });

function withoutNulls(raw: Record<string, unknown>) {
  return Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== null));
}

export function readSetObservation(raw: unknown, times: readonly number[]): ReferenceSetObject[] | undefined {
  if (!Array.isArray(raw) || !raw.length || raw.length > 512) return;
  const pieces: ReferenceSetObject[] = [];
  const parents = new Map<string, string | undefined>();
  for (const value of raw) {
    if (!value || typeof value !== "object" || !Array.isArray(value.keys) || value.keys.length > 2046) return;
    const keys = [];
    let last = -1;
    for (const key of value.keys) {
      if (!key || !Number.isInteger(key.frame) || key.frame <= last || times[key.frame] === undefined) return;
      const { frame, ...fields } = key;
      last = frame;
      keys.push({ ...withoutNulls(fields), timeUs: times[frame] });
    }
    const parsed = ReferenceSetObjectInput.safeParse({ ...withoutNulls(value), keys });
    if (!parsed.success || parents.has(parsed.data.key)) return;
    pieces.push(parsed.data);
    parents.set(parsed.data.key, parsed.data.parent);
  }
  for (const piece of pieces) {
    const path = new Set([piece.key]);
    for (let parent = piece.parent; parent !== undefined; parent = parents.get(parent)) {
      if (!parents.has(parent) || path.has(parent)) return;
      path.add(parent);
    }
  }
  return pieces;
}
