import {
  DEFAULT_VOICE_ID,
  getNodeDef,
  tableToMarkdown,
  type AudioValue,
  type CameraMoveValue,
  type DurationValue,
  type ImageValue,
  type LightRigValue,
  type LineValue,
  type PortType,
  type PortValue,
  type ReadingGuideValue,
  type SubjectValue,
  type TableValue,
  type TextValue,
  type VideoValue,
  type VoiceProfileValue,
} from "@dx/contracts";
import { inputsOf, type ContentState } from "@dx/domain";

/** What the flow engine knows about stored bytes (from the asset table, never from the renderer). */
export interface AssetMeta {
  hash: string;
  mediaType: "image" | "video" | "audio";
  mime: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  durationUs: number | null;
  /** A provider URL the bytes are still reachable at (Seedance outputs: 24 h). Lets clips chain as references. */
  remote: { url: string; expiresAt: string } | null;
  /** For a voice's preview take: the voice it was made with, which the take's node outputs. */
  voice?: { provider: string; id: string; name: string } | null;
}

export type AssetLookup = (hash: string) => AssetMeta | undefined;

/**
 * The value a node's output carries now, or null when it has none (an empty asset node, a generate node
 * that never ran). Local nodes compute theirs from parameters and inputs; nothing here touches the network.
 */
export function outputValue(s: ContentState, nodeId: string, assets: AssetLookup): PortValue | null {
  const node = s.nodes[nodeId];
  if (!node) return null;
  const p = node.params;
  switch (node.type) {
    case "asset.text": {
      const text = String(p["text"] ?? "").trim();
      return text ? ({ type: "Text", text } satisfies TextValue) : null;
    }
    case "asset.table": {
      const columns = (p["columns"] as string[] | undefined) ?? [];
      const rows = ((p["rows"] as string[][] | undefined) ?? []).filter((r) => r.some((c) => String(c).trim()));
      return rows.length ? ({ type: "Table", columns, rows } satisfies TableValue) : null;
    }
    case "asset.image":
    case "asset.video":
    case "asset.audio": {
      // A viewer shows what is wired in, and passes it on; only an unwired one holds its own file.
      const want = VIEWER_TYPE[node.type]!;
      const src = viewedSource(s, nodeId);
      if (src) {
        const v = outputValue(s, src, assets);
        const item = v ? convert(v, want)[0] : undefined;
        return item && item.type === want ? (item as PortValue) : null;
      }
      return mediaValue(node.output?.assetHash, want, assets);
    }
    case "gen.image":
    case "gen.seedream":
      return mediaValue(node.output?.assetHash, "Image", assets);
    case "gen.i2v":
    case "gen.t2v":
      return mediaValue(node.output?.assetHash, "Video", assets);
    case "gen.tts":
    case "gen.dialogue":
      return mediaValue(node.output?.assetHash, "Audio", assets);
    case "gen.voice":
    case "ref.voice": {
      const hash = node.output?.assetHash;
      const voice = hash ? assets(hash)?.voice : null;
      if (!hash || !voice) return null;
      return { type: "VoiceProfile", voiceId: voice.id, name: voice.name, provider: voice.provider, sample: mediaValue(hash, "Audio", assets) as AudioValue } satisfies VoiceProfileValue;
    }
    case "an.transcribe":
    case "an.describe": {
      const text = resultText(p["result"]);
      return text ? ({ type: "Text", text } satisfies TextValue) : null;
    }
    case "ref.line": {
      // The line as written, marks and all: the speech adapters read the marks (marks.ts).
      const text = String(p["text"] ?? "");
      return text.trim() ? ({ type: "Line", text: text.trim() } satisfies LineValue) : null;
    }
    case "ref.timbre": {
      const voiceId = String(p["voice"] ?? "").trim() || DEFAULT_VOICE_ID;
      return { type: "VoiceProfile", voiceId, name: String(p["name"] ?? "").trim() || node.title?.trim() || "", provider: "mosi" } satisfies VoiceProfileValue;
    }
    case "ref.duration": {
      const seconds = Number(p["seconds"] ?? 0);
      return Number.isFinite(seconds) && seconds > 0 ? ({ type: "Duration", durationUs: Math.round(seconds * 1e6) } satisfies DurationValue) : null;
    }
    case "ref.reading": {
      // Rows of written → read; blank or half-filled rows are skipped, so an empty guide still carries its numbers switch.
      const rules = ((p["rules"] as string[][] | undefined) ?? [])
        .map((r) => ({ write: String(r[0] ?? "").trim(), read: String(r[1] ?? "").trim() }))
        .filter((r) => r.write && r.read);
      return { type: "ReadingGuide", rules, numbers: p["numbers"] !== false } satisfies ReadingGuideValue;
    }
    case "ref.threeview": {
      const views: SubjectValue["views"] = {};
      for (const view of ["front", "side", "back"] as const) {
        const v = firstInput(s, nodeId, view, "Image", assets);
        if (v) views[view] = v as ImageValue;
      }
      const name = String(p["name"] ?? "").trim();
      const words = String(p["words"] ?? "").trim();
      if (!views.front && !views.side && !views.back && !name && !words) return null;
      return { type: "Subject", kind: String(p["kind"] ?? "product"), name, words, views } satisfies SubjectValue;
    }
    case "ctl.lighting":
      return {
        type: "LightRig",
        key: String(p["key"] ?? "window"),
        temperature: Number(p["temperature"] ?? 4300),
        softness: Number(p["softness"] ?? 0.7),
        direction: Number(p["direction"] ?? 300),
        fill: Number(p["fill"] ?? 0.4),
      } satisfies LightRigValue;
    case "ctl.camera":
      return {
        type: "CameraMove",
        move: String(p["move"] ?? "push_in"),
        speed: String(p["speed"] ?? "slow"),
        lens: Number(p["lens"] ?? 35),
        height: String(p["height"] ?? "eye"),
      } satisfies CameraMoveValue;
    default:
      return null;
  }
}

/** The media asset nodes, which also show (and pass on) what is wired into their Source input. */
export const VIEWER_TYPE: Readonly<Record<string, "Image" | "Video" | "Audio">> = { "asset.image": "Image", "asset.video": "Video", "asset.audio": "Audio" };

/** The node wired into a viewer's Source input, or null when it has none (or is not a viewer). */
export function viewedSource(s: ContentState, nodeId: string): string | null {
  const node = s.nodes[nodeId];
  if (!node || !VIEWER_TYPE[node.type]) return null;
  return inputsOf(s, nodeId).get("source")?.[0]?.source ?? null;
}

/** The node that actually makes what a viewer shows: through any chain of viewers, the first node that is not one. */
export function producerOf(s: ContentState, nodeId: string): string {
  let id = nodeId;
  for (let i = 0; i < 64; i++) {
    const next = viewedSource(s, id);
    if (!next) return id;
    id = next;
  }
  return id;
}

function mediaValue(hash: string | undefined, type: "Image" | "Video" | "Audio", assets: AssetLookup): PortValue | null {
  if (!hash) return null;
  const m = assets(hash);
  const base = { assetHash: hash, mime: m?.mime };
  if (type === "Image") return { type, ...base, width: m?.width ?? undefined, height: m?.height ?? undefined } satisfies ImageValue;
  if (type === "Video")
    return { type, ...base, width: m?.width ?? undefined, height: m?.height ?? undefined, durationUs: m?.durationUs ?? undefined } satisfies VideoValue;
  return { type, ...base, durationUs: m?.durationUs ?? undefined } satisfies AudioValue;
}

/**
 * The values arriving at one input port, converted to the port's type (the node definitions' conversions).
 * Video → Image needs a frame grab: it comes back as `{needsFrame: video}` so the executor can extract it.
 */
export type InputItem = PortValue | { type: "FrameOf"; video: VideoValue };

export function inputValues(s: ContentState, nodeId: string, port: string, want: PortType, assets: AssetLookup): InputItem[] {
  const edges = inputsOf(s, nodeId).get(port) ?? [];
  const out: InputItem[] = [];
  for (const e of edges) {
    const v = outputValue(s, e.source, assets);
    if (!v) continue;
    out.push(...convert(v, want));
  }
  return out;
}

function firstInput(s: ContentState, nodeId: string, port: string, want: PortType, assets: AssetLookup): InputItem | null {
  return inputValues(s, nodeId, port, want, assets)[0] ?? null;
}

export function convert(v: PortValue, want: PortType): InputItem[] {
  if (v.type === want) return [v];
  if (v.type === "Table" && want === "Text") return [{ type: "Text", text: tableToMarkdown(v) }];
  if (v.type === "Video" && want === "Image") return [{ type: "FrameOf", video: v }];
  if (v.type === "Subject" && want === "Image") {
    return [v.views.front, v.views.side, v.views.back].filter((x): x is ImageValue => !!x);
  }
  if (v.type === "VoiceProfile" && want === "Audio") return v.sample ? [v.sample] : [];
  // Plain words are spoken as they are; a line never turns back into text.
  if (v.type === "Text" && want === "Line") return [{ type: "Line", text: v.text, ...(v.pending ? { pending: true } : {}) }];
  if (v.type === "Table" && want === "Line") return [{ type: "Line", text: tableToMarkdown(v) }];
  return [];
}

/** A wired Length node's seconds (to the hundredth), which replace a node's own length setting. */
export function wiredSeconds(items: InputItem[] | undefined): number | null {
  const d = (items ?? []).find((i): i is DurationValue => i.type === "Duration");
  return d && d.durationUs > 0 ? Math.round(d.durationUs / 1e4) / 100 : null;
}

/** The words an answering node holds (written by the engine as its `result` parameter). */
export function resultText(result: unknown): string {
  const r = result as { text?: unknown } | null | undefined;
  return typeof r?.text === "string" ? r.text.trim() : "";
}

/** The upstream nodes wired into `nodeId` whose outputs are missing: they block it. */
export function emptyUpstreams(s: ContentState, nodeId: string, assets: AssetLookup): string[] {
  const def = getNodeDef(s.nodes[nodeId]?.type ?? "");
  if (!def) return [];
  const out: string[] = [];
  for (const [, edges] of inputsOf(s, nodeId)) {
    for (const e of edges) if (!outputValue(s, e.source, assets)) out.push(e.source);
  }
  return [...new Set(out)];
}
