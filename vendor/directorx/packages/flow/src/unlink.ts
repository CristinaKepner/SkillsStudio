import { getNodeDef, type CanvasView, type GraphPatch } from "@dx/contracts";
import { Board, cardSize, editLayout, INSET, panelAround, roleColour, type Box, type Panel } from "./board";

/** A change to one part of an old linked segment, made by the person on the timeline: where it now starts, how long it
 *  lasts, how far into its media it begins, and its track. */
export interface UnlinkChange {
  /** The part's timeline item id (`<segment>:picture`, `:voice` or `:music`). */
  item: string;
  startUs?: number;
  durationUs?: number;
  trimUs?: number;
  trackId?: string;
}

export interface Unlinked {
  /** The patches in steps of at most 100 changes: sent in order under one impact, they undo as one step. */
  steps: GraphPatch[][];
  /** The segment each part became, by the part's timeline item id. */
  made: Map<string, string>;
}

const secs = (us: number) => Math.round(us / 1000) / 1000;
const HOUR_US = 3_600_000_000;
const clampUs = (us: number, lo = 0) => Math.min(HOUR_US, Math.max(lo, us));

/**
 * Old linked segments (picture, voice and music in one node) made into segments on tracks: since r44 by the first move,
 * trim or track change of any part on the timeline, that change made in the same step. Each part plays where it played:
 * the picture for its segment's whole length, with its crossfade; the voice at its offset, stopping where its segment
 * did; each music bed, looping where it runs longer than its music. A part whose source has made nothing yet becomes a
 * segment too, in its place and for its length, so the cut stays the same until it is made. On the canvas the new
 * segments sit on one group, laid out as the timeline has them: the group the old ones were all on, or a new edit group
 * where the board puts one.
 */
export function unlinkPatches(
  view: CanvasView,
  opts: { names: { voice: string; music: string; edit: string }; newId: () => string; change?: UnlinkChange; sizeOf?: (nodeId: string) => { w: number; h: number } | undefined },
): Unlinked {
  const tl = view.timeline;
  if (!tl.segments.length) return { steps: [], made: new Map() };
  const def = getNodeDef("edit.clip")!;
  const lane = (key: "picture" | "voice" | "music") => tl.tracks.find((x) => x.key === key)?.id ?? key;
  const order = new Map(tl.tracks.map((t, i) => [t.id, i]));
  const legacy = new Set(tl.segments.map((s) => s.nodeId));

  interface Part {
    id: string;
    item: string;
    title: string;
    source: string;
    sourcePort: string;
    parameters: Record<string, unknown>;
    startUs: number;
    seg: string;
  }
  const parts: Part[] = [];
  for (const seg of tl.segments) {
    for (const part of ["picture", "voice", "music"] as const) {
      const edge = view.edges.find((e) => e.target === seg.nodeId && e.targetPort === part);
      if (!edge) continue;
      const it = tl.items.find((x) => x.nodeId === seg.nodeId && x.part === part);
      let parameters: Record<string, unknown>;
      if (it?.clip) {
        parameters = { track: it.trackId, start: secs(it.startUs), length: secs(it.durationUs), trim: secs(it.trimUs), volume: it.volume, fade_in: secs(it.fadeInUs), fade_out: secs(it.fadeOutUs), loop: it.loop };
      } else if (part === "music") {
        // Music already playing in a bed that began with an earlier segment is in that bed.
        if (seg.music) continue;
        parameters = { track: lane("music"), start: secs(seg.startUs), length: secs(seg.durationUs), volume: seg.musicVolume, fade_in: 0.8, fade_out: 0.8, loop: true };
      } else if (part === "voice") {
        // Not made yet: it starts at its offset and stops where its segment ended, as it would have.
        parameters = { track: lane("voice"), start: secs(seg.startUs + seg.voiceAtUs), length: secs(Math.max(100_000, seg.durationUs - seg.voiceAtUs)), volume: seg.voiceVolume };
      } else {
        // Not made yet: it holds its segment's place for the segment's length, whatever that length came from.
        parameters = { track: it?.trackId ?? lane("picture"), start: secs(seg.startUs), length: secs(seg.durationUs), volume: seg.clipVolume, fade_in: secs(it?.fadeInUs ?? 0), fade_out: secs(it?.fadeOutUs ?? 0) };
      }
      const item = it?.id ?? `${seg.nodeId}:${part}`;
      const c = opts.change;
      if (c && c.item === item) {
        if (c.startUs !== undefined) parameters["start"] = secs(clampUs(c.startUs));
        if (c.durationUs !== undefined) parameters["length"] = secs(clampUs(c.durationUs, 100_000));
        if (c.trimUs !== undefined) parameters["trim"] = secs(clampUs(c.trimUs));
        if (c.trackId !== undefined) parameters["track"] = c.trackId;
      }
      const name = { picture: "", voice: opts.names.voice, music: opts.names.music }[part];
      parts.push({
        id: opts.newId(),
        item,
        title: [seg.title, name].filter(Boolean).join(" · ").slice(0, 80),
        source: edge.source,
        sourcePort: edge.sourcePort,
        parameters,
        startUs: Math.round(Number(parameters["start"]) * 1e6),
        seg: seg.nodeId,
      });
    }
  }

  // On the canvas: one row per track, each left to right by where it starts.
  const trackOf = (p: Part) => tl.tracks.find((t) => t.id === p.parameters["track"]) ?? tl.tracks.find((t) => t.key === p.parameters["track"]);
  const cards = parts
    .map((p) => ({ key: p.id, ...cardSize("edit.clip"), row: order.get(trackOf(p)?.id ?? "") ?? 0, at: p.startUs }))
    .sort((a, b) => a.row - b.row || a.at - b.at);
  const inner = editLayout(cards);
  const size = (n: CanvasView["nodes"][number]) => opts.sizeOf?.(n.id) ?? cardSize(n.type, n.params);
  const boxOf = (n: CanvasView["nodes"][number]): Box & { id: string } => ({ id: n.id, x: n.position.x, y: n.position.y, ...size(n) });
  const old = view.nodes.filter((n) => legacy.has(n.id));
  const homes = new Set(old.map((n) => n.group));
  const home = homes.size === 1 ? [...homes][0]! : null;
  const board = new Board(
    view.groups.map((g): Panel => ({ id: g.id, role: g.role, box: { x: g.position.x, y: g.position.y, w: g.size.width, h: g.size.height } })),
    view.nodes.filter((n) => !n.group && !legacy.has(n.id)).map(boxOf),
  );
  const first: GraphPatch[] = [];
  let group: string;
  let at: { x: number; y: number };
  const block = { w: Math.max(...cards.map((c) => inner.get(c.key)!.x + c.w), 224), h: Math.max(...cards.map((c) => inner.get(c.key)!.y + c.h), 150) };
  if (home) {
    // All on one group: the new segments go where the old ones were on it, and the panel fits what it now holds.
    group = home;
    const corner = { x: Math.min(...old.map((n) => n.position.x)), y: Math.min(...old.map((n) => n.position.y)) };
    at = corner;
    const stays = view.nodes.filter((n) => n.group === home && !legacy.has(n.id)).map(boxOf);
    const panel = panelAround([...stays, { x: corner.x, y: corner.y, ...block }]);
    board.resize(home, panel);
    first.push({ operation: "set", targetId: home, data: { kind: "group", position: { x: panel.x, y: panel.y }, size: { width: panel.w, height: panel.h } } });
  } else {
    group = opts.newId();
    const panel = board.place(group, "edit", { w: block.w + INSET.x + 28, h: block.h + INSET.y + 28 });
    at = { x: panel.x + INSET.x, y: panel.y + INSET.y };
    const color = roleColour("edit", view.groups.map((g) => g.color));
    first.push({ operation: "add", targetId: group, data: { kind: "group", title: opts.names.edit, color, role: "edit", position: { x: panel.x, y: panel.y }, size: { width: panel.w, height: panel.h } } });
  }
  // Panels in the way move aside, their nodes with them.
  for (const id of board.moves().keys()) {
    if (id === group) continue;
    const box = board.box(id)!;
    first.push({ operation: "set", targetId: id, data: { kind: "group", position: { x: box.x, y: box.y } } });
  }

  // From the end, so a step that fails leaves the first segments linked, timed from the start as they always were.
  const steps: GraphPatch[][] = [first];
  const made = new Map<string, string>();
  for (const seg of [...tl.segments].reverse()) {
    const patches: GraphPatch[] = [];
    for (const p of parts.filter((x) => x.seg === seg.nodeId)) {
      const q = inner.get(p.id)!;
      made.set(p.item, p.id);
      patches.push({
        operation: "add",
        targetId: p.id,
        data: { nodeType: def.id, version: def.version, position: { x: Math.round(at.x + q.x), y: Math.round(at.y + q.y) }, group, ...(p.title ? { title: p.title } : {}), parameters: p.parameters },
      });
      patches.push({ operation: "connect", targetId: opts.newId(), data: { source: p.source, sourcePort: p.sourcePort, target: p.id, targetPort: "media" } });
    }
    patches.push({ operation: "remove", targetId: seg.nodeId, data: {} });
    if (steps.at(-1)!.length + patches.length > 100) steps.push([]);
    steps.at(-1)!.push(...patches);
  }
  return { steps: steps.filter((s) => s.length), made };
}
