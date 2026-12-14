import { createHash } from "node:crypto";
import { canonicalJson } from "@dx/domain";

export function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

/** `sha256:<hex>` of the canonical JSON of a value. */
export function hashOf(value: unknown): string {
  return "sha256:" + sha256Hex(canonicalJson(value));
}
