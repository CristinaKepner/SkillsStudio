export type MediaToolStatus =
  | { phase: "idle" | "checking" | "installing" | "ready" }
  | { phase: "failed"; reason: string };
