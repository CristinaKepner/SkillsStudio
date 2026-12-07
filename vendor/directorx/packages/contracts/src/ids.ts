import { z } from "zod";

/** Opaque logical identity (contract: format uuid). A UUID is an identity, never an ordering clock. */
export const Uuid = z.uuid();
export type Uuid = string;

/** Content address of immutable bytes: lowercase `sha256:<64 hex>`. */
export const AssetHash = z.string().regex(/^sha256:[0-9a-f]{64}$/);
export type AssetHash = string;

/** Same shape as AssetHash; used for semantic input hashes and plan fingerprints. */
export const Sha256 = AssetHash;

export const PROTOCOL = "directorx/1" as const;
/** Reducer version stamped on every event; bump when reduce() changes meaning. */
export const REDUCER_VERSION = "mvp-0.2.3";
/** The recipe pin for MVP projects. Recipes arrive with the Choice Protocol; the MVP canvas has none. */
export const MVP_RECIPE_PIN = "mvp-canvas@0.1";

export function newId(): Uuid {
  return globalThis.crypto.randomUUID();
}

export function isUuid(v: unknown): v is Uuid {
  return Uuid.safeParse(v).success;
}

export function isAssetHash(v: unknown): v is AssetHash {
  return AssetHash.safeParse(v).success;
}

/** Microseconds: every duration in the domain is an integer number of µs. */
export const Duration = z.int().min(0).max(9_000_000_000_000);
export const seconds = (s: number): number => Math.round(s * 1_000_000);
