import { useEffect, useState } from "react";
import { DEFAULT_VOICE_ID, type CanvasView, type NodeView } from "@dx/contracts";
import { dx, type VoiceInfo } from "./bridge";
import { nodeTitle } from "./format";
import { t } from "./i18n";

/**
 * The voices on the person's Moss API account, loaded once per session by whatever first needs them (the
 * inspector's picker, a voice-over node naming its voice). The core holds the key and asks MOSI; the
 * renderer only ever sees ids and names.
 */
export interface VoiceState {
  status: "idle" | "loading" | "ready" | "failed";
  voices: VoiceInfo[];
}

let state: VoiceState = { status: "idle", voices: [] };
const listeners = new Set<() => void>();

function publish(next: VoiceState): void {
  state = next;
  for (const l of listeners) l();
}

export function loadVoices(force = false): void {
  if (state.status === "loading" || (state.status === "ready" && !force)) return;
  if (state.status === "failed" && !force) return;
  publish({ status: "loading", voices: state.voices });
  dx()
    .providers.voices()
    .then(
      (voices) => publish({ status: "ready", voices }),
      () => publish({ status: "failed", voices: [] }),
    );
}

export function useVoices(autoload: boolean): VoiceState {
  const [, tick] = useState(0);
  useEffect(() => {
    const l = () => tick((x) => x + 1);
    listeners.add(l);
    if (autoload) loadVoices();
    return () => {
      listeners.delete(l);
    };
  }, [autoload]);
  return state;
}

export function voiceName(id: string, voices: VoiceInfo[]): string {
  if (!id || id === DEFAULT_VOICE_ID) return t("insp.voice.default");
  return voices.find((v) => v.id === id)?.name || t("insp.voice.other", { id: id.slice(0, 8) });
}

/**
 * The voice a node wired into a voice input speaks in: a Voice node's role and library voice, or the voice a
 * voice design or a recording made (named by its take).
 */
export function wiredVoiceName(src: NodeView, view: CanvasView, voices: VoiceInfo[]): string {
  if (src.type === "ref.timbre") {
    const role = String(src.params["name"] ?? "").trim();
    const name = voiceName(String(src.params["voice"] ?? ""), voices);
    return role ? `${role} · ${name}` : name;
  }
  return (src.output ? view.assets[src.output.assetHash]?.voice?.name : null) || nodeTitle(src);
}

/** Voice ids a node needs named: its own picks and the Voice nodes wired into it (default voice excluded). */
export function voicesUsed(n: NodeView, view: CanvasView): string[] {
  const own = ["voice", "voice_a", "voice_b"].map((k) => String(n.params[k] ?? ""));
  const wired = view.edges
    .filter((e) => e.target === n.id || e.source === n.id)
    .map((e) => view.nodes.find((x) => x.id === (e.target === n.id ? e.source : e.target)))
    .filter((x): x is NodeView => x?.type === "ref.timbre")
    .map((x) => String(x.params["voice"] ?? ""));
  const self = n.type === "ref.timbre" ? [String(n.params["voice"] ?? "")] : [];
  return [...own, ...wired, ...self].filter((v) => v && v !== DEFAULT_VOICE_ID);
}
