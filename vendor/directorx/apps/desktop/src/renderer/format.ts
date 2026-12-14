import { DEFAULT_TRACKS, getNodeDef, type CanvasView, type Failure, type GroupView, type Money, type NodeView, type TimelineTrack } from "@dx/contracts";
import { lang, l10n, t } from "./i18n";

export function yuan(m: Money | null | undefined, digits = 2): string {
  if (!m) return "¥0.00";
  const y = m.micros / 1_000_000;
  if (m.micros > 0 && y < 0.01) return `¥${y.toFixed(4)}`;
  return `¥${y.toFixed(digits)}`;
}

/** One plain sentence for a failure, from its code and safe details (R-F3: never a raw error). */
export function failureText(f: Failure | null | undefined): string {
  if (!f) return "";
  const d = f.details as Record<string, unknown>;
  const reason = typeof d["reason"] === "string" ? (d["reason"] as string) : null;
  if (f.code === "budget.cap") {
    const m = (k: string) => yuan({ currency: "CNY", micros: Number(d[k] ?? 0) });
    return `${t("error.budget.cap")} ${t("reason.budget", { spent: m("spent"), reserved: m("reserved"), cap: m("cap"), needed: m("needed") })}`;
  }
  if (reason && t(`reason.${reason}`) !== `reason.${reason}`) {
    // Every plain detail can fill the copy ({max}, {seconds}, {model}…); two have friendlier names.
    const vars: Record<string, string> = {};
    for (const [k, v] of Object.entries(d)) if (typeof v === "string" || typeof v === "number") vars[k] = String(v);
    return t(`reason.${reason}`, { ...vars, what: String(d["missing"] ?? ""), to: String(d["to"] ?? d["port"] ?? "") });
  }
  const base = t(`error.${f.code}`);
  const vendorMsg = typeof d["message"] === "string" && d["message"] ? ` (${String(d["message"]).slice(0, 140)})` : "";
  return base + (f.code.startsWith("vendor.") ? vendorMsg : "");
}

/** Why a node cannot run, naming its missing inputs by their labels and empty upstream nodes by their titles. */
export function blockedLine(f: Failure, node: NodeView | undefined, view: CanvasView | null): string {
  const d = f.details as Record<string, unknown>;
  if (d["reason"] !== "missing-input" || !node) return failureText(f);
  const def = getNodeDef(node.type);
  const names = String(d["missing"] ?? "")
    .split(",")
    .filter(Boolean)
    .map((m) => {
      const port = def?.inputs.find((p) => p.name === m);
      if (port) return l10n(port.label);
      const up = view?.nodes.find((x) => x.id === m);
      return up ? t("node.emptyUpstream", { node: nodeTitle(up) }) : m;
    });
  return t("node.blockedBy", { what: names.join(lang() === "zh" ? "、" : ", ") });
}

export function nodeTitle(n: Pick<NodeView, "type" | "title">): string {
  return n.title || l10n(getNodeDef(n.type)?.title) || n.type;
}

export function elapsed(fromIso: string | null | undefined, now = Date.now()): string {
  if (!fromIso) return "0:00";
  const s = Math.max(0, Math.floor((now - Date.parse(fromIso)) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function seconds(us: number | null | undefined): string {
  if (!us) return "";
  const s = us / 1e6;
  return s < 60 ? `0:${String(Math.round(s)).padStart(2, "0")}` : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
}

export const PROVIDER_NAME: Record<string, { en: string; zh: string }> = {
  "volcengine-ark": { en: "Seedance (Volcengine Ark)", zh: "Seedance（火山方舟）" },
  "moss-image-hf": { en: "MOSS-Image", zh: "MOSS-Image" },
  "volcengine-seedream": { en: "Seedream (Volcengine Ark)", zh: "Seedream（火山方舟）" },
  "mosi-tts": { en: "MOSS-TTS (MOSI)", zh: "MOSS-TTS（MOSI）" },
  "mosi-voice": { en: "MOSS voices (MOSI)", zh: "MOSS 音色（MOSI）" },
  "mosi-asr": { en: "MOSS-Transcribe (MOSI)", zh: "MOSS-Transcribe（MOSI）" },
  "mosi-vl": { en: "MOSS-VL (MOSI)", zh: "MOSS-VL（MOSI）" },
};

/** A slider's step for a range: the finest of 1, 2 and 5 times a power of ten that keeps it to about a hundred and fifty steps. */
export function stepFor(span: number): number {
  for (const c of [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100]) if (span / c <= 150) return c;
  return 100;
}

/** A number as typed, to its step's precision (0.30000000000000004 shows as 0.3). */
export function trimNumber(x: number, digits = 2): string {
  return String(Math.round(x * 10 ** digits) / 10 ** digits);
}

/** A track's name: the one it was given, or a default track's in the app's language. */
export function trackTitle(tr: TimelineTrack | undefined): string {
  if (!tr) return "";
  if (tr.title) return tr.title;
  const d = DEFAULT_TRACKS.find((x) => x.key === tr.key);
  return d ? l10n(d.title) : t("timeline.track");
}

/** A group's name: the one it was given, or "Group". */
export const groupTitle = (g: GroupView) => g.title || t("group.untitled");
