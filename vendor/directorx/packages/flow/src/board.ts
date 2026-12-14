import { getNodeDef, GROUP_ROLE_INFO, type GroupRole, type SwatchId } from "@dx/contracts";

/**
 * The board (r44): where things go on the canvas, the same way every time, so a canvas reads at a glance and nothing
 * piles up. Every node sits on a group, one panel for one job, and a group's nodes run left to right the way their
 * wires do. The groups lie in three bands, top to bottom: what many shots share (the brief, the look, characters,
 * products, places, voices), then the scenes in story order, then the edit. A band runs left to right and wraps to a
 * new row once it is wide. The board moves only the groups it lays out (those with a role); the person's own groups and
 * nodes on no group stay where they are, and the board goes around them.
 */

export interface Point {
  x: number;
  y: number;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Spacing in canvas units: between a group's columns and rows of cards, a panel's padding and header, between panels and
 *  bands, and how wide a band runs before it wraps. */
export const BOARD = { colGap: 96, rowGap: 40, pad: 28, head: 40, groupGap: 96, bandGap: 160, rowWidth: 5200, origin: { x: 80, y: 80 } } as const;

// Card sizes as the canvas draws them, measured on real projects (r44) and rounded up, so laid-out cards never touch.
const WIDTH: Record<string, number> = { asset: 224, reference: 224, generate: 272, understand: 224, edit: 224 };
const HEIGHT: Record<string, number> = {
  "asset.text": 180,
  "asset.table": 200,
  "ref.threeview": 250,
  "ref.line": 200,
  "ref.duration": 96,
  "ref.reading": 130,
  "ref.timbre": 120,
  "ref.voice": 250,
  "ctl.lighting": 120,
  "ctl.camera": 120,
  "gen.image": 300,
  "gen.seedream": 350,
  "gen.i2v": 380,
  "gen.t2v": 380,
  "gen.tts": 290,
  "gen.dialogue": 300,
  "gen.voice": 260,
  "an.transcribe": 280,
  "an.describe": 345,
  "edit.clip": 150,
  "edit.segment": 170,
};

/** A card's size: a picture, clip or sound viewer is as wide as it was made (300 at first), a picture or clip as tall as
 *  its media's shape (height over width; a portrait shape when it is not known yet). */
export function cardSize(type: string, params: Record<string, unknown> = {}, aspect?: number | null): { w: number; h: number } {
  const viewer = Math.min(960, Math.max(200, Number(params["size"]) || 300));
  if (type === "asset.image" || type === "asset.video") return { w: viewer, h: Math.round(112 + viewer * Math.min(16 / 9, Math.max(0.3, aspect ?? 16 / 9))) };
  if (type === "asset.audio") return { w: viewer, h: 170 };
  return { w: WIDTH[getNodeDef(type)?.category ?? "asset"] ?? 224, h: HEIGHT[type] ?? 240 };
}

export const right = (b: Box) => b.x + b.w;
export const bottom = (b: Box) => b.y + b.h;

/** Do two boxes overlap, or come closer than `gap`? */
export function overlaps(a: Box, b: Box, gap = 0): boolean {
  return a.x < right(b) + gap && b.x < right(a) + gap && a.y < bottom(b) + gap && b.y < bottom(a) + gap;
}

/** The box around several boxes. */
export function around(boxes: Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map(right)) - x, h: Math.max(...boxes.map(bottom)) - y };
}

/** A group's panel just larger than its cards, with its header above them. */
export function panelAround(boxes: Box[]): Box {
  const b = around(boxes);
  return { x: Math.round(b.x - BOARD.pad), y: Math.round(b.y - BOARD.pad - BOARD.head), w: Math.round(b.w + BOARD.pad * 2), h: Math.round(b.h + BOARD.pad * 2 + BOARD.head) };
}

/** Where the cards of a panel start, from the panel's corner. */
export const INSET = { x: BOARD.pad, y: BOARD.pad + BOARD.head } as const;

export interface Card {
  key: string;
  w: number;
  h: number;
}
export interface Link {
  from: string;
  to: string;
}

/**
 * Cards in columns by how far they are from the card their wires end in: inputs sit right before what they feed, so no
 * wire runs behind a card, and each card is centred on its inputs. Cards with no placed inputs keep their order.
 * Positions are from (0, 0), the top-left of the block.
 */
export function flowLayout(cards: Card[], links: Link[]): Map<string, Point> {
  const keys = new Set(cards.map((c) => c.key));
  const outs = new Map<string, string[]>();
  const ins = new Map<string, string[]>();
  for (const l of links) {
    if (!keys.has(l.from) || !keys.has(l.to) || l.from === l.to) continue;
    outs.set(l.from, [...(outs.get(l.from) ?? []), l.to]);
    ins.set(l.to, [...(ins.get(l.to) ?? []), l.from]);
  }
  const toSink = new Map<string, number>();
  const visit = (k: string, path: Set<string>): number => {
    const known = toSink.get(k);
    if (known !== undefined) return known;
    if (path.has(k)) return 0; // a cycle: the core refuses those; just don't loop
    path.add(k);
    const v = Math.max(-1, ...(outs.get(k) ?? []).map((t) => visit(t, path))) + 1;
    path.delete(k);
    toSink.set(k, v);
    return v;
  };
  for (const c of cards) visit(c.key, new Set());
  const last = Math.max(0, ...toSink.values());
  const col = (k: string) => last - (toSink.get(k) ?? 0);
  const size = new Map(cards.map((c) => [c.key, c]));
  const pos = new Map<string, Point>();
  let x = 0;
  for (let c = 0; c <= last; c++) {
    const members = cards.filter((n) => col(n.key) === c);
    const want = members.map((n, i) => {
      const from = (ins.get(n.key) ?? []).filter((s) => pos.has(s)).map((s) => pos.get(s)!.y + size.get(s)!.h / 2);
      return { n, i, y: from.length ? from.reduce((a, b) => a + b, 0) / from.length - n.h / 2 : null };
    });
    want.sort((a, b) => (a.y ?? a.i * 1e6) - (b.y ?? b.i * 1e6) || a.i - b.i);
    let floor = 0;
    for (const w of want) {
      const y = Math.max(w.y ?? floor, floor);
      pos.set(w.n.key, { x, y: Math.round(y) });
      floor = y + w.n.h + BOARD.rowGap;
    }
    if (members.length) x += Math.max(...members.map((n) => n.w)) + BOARD.colGap;
  }
  return pos;
}

/** Segments laid out as the timeline has them: a row for each track, top to bottom, each row left to right in the order
 *  given, so a segment with no start of its own still follows the one before it. */
export function editLayout(cards: Array<Card & { row: number }>): Map<string, Point> {
  const rows = [...new Set(cards.map((c) => c.row))].sort((a, b) => a - b);
  const pos = new Map<string, Point>();
  let y = 0;
  for (const r of rows) {
    const line = cards.filter((c) => c.row === r);
    let x = 0;
    for (const c of line) {
      pos.set(c.key, { x, y });
      x += c.w + BOARD.rowGap;
    }
    y += Math.max(...line.map((c) => c.h)) + BOARD.rowGap;
  }
  return pos;
}

/** The size of a laid-out block of cards. */
export function blockSize(cards: Card[], pos: Map<string, Point>): { w: number; h: number } {
  if (!cards.length) return { w: 0, h: 0 };
  return { w: Math.max(...cards.map((c) => pos.get(c.key)!.x + c.w)), h: Math.max(...cards.map((c) => pos.get(c.key)!.y + c.h)) };
}

/** A group's colour for its role: the role's first swatch the board has not used yet, or its first. */
export function roleColour(role: GroupRole, used: string[]): SwatchId {
  const colours = GROUP_ROLE_INFO[role].colors;
  const count = used.filter((c) => (colours as readonly string[]).includes(c)).length;
  return colours[count % colours.length]!;
}

/** A panel on the board: one the board lays out (it has a role), or one it only goes around. */
export interface Panel {
  id: string;
  role: GroupRole | null;
  box: Box;
}

/**
 * The canvas as the board sees it: panels, and the cards on no panel (which it never moves). Changes are made on the
 * copy and read back as moves.
 */
export class Board {
  readonly panels: Panel[];
  readonly loose: Array<Box & { id: string }>;
  private readonly start = new Map<string, Point>();

  constructor(panels: Panel[], loose: Array<Box & { id: string }>) {
    this.panels = panels.map((p) => ({ ...p, box: { ...p.box } }));
    this.loose = loose.map((b) => ({ ...b }));
    for (const p of this.panels) this.start.set(p.id, { x: p.box.x, y: p.box.y });
  }

  private everything(): Box[] {
    return [...this.panels.map((p) => p.box), ...this.loose];
  }

  /** The top-left of what is on the canvas, or the board's own corner on an empty one. */
  corner(): Point {
    const all = this.everything();
    return all.length ? { x: Math.min(...all.map((b) => b.x)), y: Math.min(...all.map((b) => b.y)) } : { ...BOARD.origin };
  }

  /** What the board must go around: the cards on no panel, and the panels with no role. */
  obstacles(except?: string): Box[] {
    return [...this.loose.filter((b) => b.id !== except), ...this.panels.filter((p) => p.role === null && p.id !== except).map((p) => p.box)];
  }

  private bandOf(p: Panel): number {
    return p.role ? GROUP_ROLE_INFO[p.role].band : -1;
  }

  /**
   * Where a new panel of this role and size goes: after the last panel of its band (on a new row once the band is
   * wide), or below the bands above it when it is the band's first; past anything it would lie over. The panel is added
   * to the board, and panels it lands on move out of its way.
   */
  place(id: string, role: GroupRole, size: { w: number; h: number }): Box {
    const band = GROUP_ROLE_INFO[role].band;
    const mine = this.panels.filter((p) => p.role && this.bandOf(p) === band);
    const corner = this.corner();
    let box: Box;
    if (mine.length) {
      const lastTop = Math.max(...mine.map((p) => p.box.y));
      const row = mine.filter((p) => p.box.y > lastTop - 200);
      const last = row.reduce((a, b) => (right(b.box) > right(a.box) ? b : a));
      const left = Math.min(...mine.map((p) => p.box.x));
      box = { x: right(last.box) + BOARD.groupGap, y: last.box.y, ...size };
      if (right(box) > left + BOARD.rowWidth) box = { x: left, y: Math.max(...mine.map((p) => bottom(p.box))) + BOARD.groupGap, ...size };
    } else {
      // The band's first: below the bands above it; on a canvas the board has not laid out yet, the top band goes above
      // what is there and the others below it.
      const above = this.panels.filter((p) => p.role && this.bandOf(p) < band);
      const rest = this.obstacles();
      if (above.length) box = { x: corner.x, y: Math.max(...above.map((p) => bottom(p.box))) + BOARD.bandGap, ...size };
      else if (!rest.length) box = { x: corner.x, y: corner.y, ...size };
      else if (band === 0) box = { x: corner.x, y: corner.y - size.h - BOARD.bandGap, ...size };
      else box = { x: corner.x, y: Math.max(...rest.map(bottom)) + BOARD.bandGap, ...size };
    }
    box = this.clear(box);
    this.panels.push({ id, role, box });
    this.start.set(id, { x: box.x, y: box.y });
    this.settle(id);
    return { ...box };
  }

  /** A box moved right, past whatever it would lie over that the board cannot move, until it lies over nothing. */
  private clear(box: Box, except?: string): Box {
    const b = { ...box };
    for (let i = 0; i < 200; i++) {
      const hit = this.obstacles(except).filter((o) => overlaps(b, o, BOARD.groupGap / 2));
      if (!hit.length) return b;
      b.x = Math.max(...hit.map(right)) + BOARD.groupGap;
    }
    return b;
  }

  /** A panel's box changed (it grew, or moved): the board's panels it now lies over move out of its way, down or right. */
  resize(id: string, box: Box): void {
    const p = this.panels.find((x) => x.id === id);
    if (!p) return;
    p.box = { ...box };
    this.settle(id);
  }

  /** Moves the board's panels out of the way of `id`, and of each other as they move. Panels below (or in a lower band) go
   *  down; panels beside it go right. Each still goes past what it cannot move. */
  private settle(id: string): void {
    const queue = [id];
    for (let guard = 0; queue.length && guard < 400; guard++) {
      const from = queue.shift();
      const src = this.panels.find((x) => x.id === from);
      if (!src) continue;
      for (const p of this.panels) {
        if (p.id === src.id || !p.role || !overlaps(p.box, src.box, BOARD.groupGap / 2 - 1)) continue;
        const below = this.bandOf(p) > this.bandOf(src) || p.box.y >= src.box.y + 1;
        if (below) p.box.y = bottom(src.box) + BOARD.groupGap;
        else p.box.x = right(src.box) + BOARD.groupGap;
        // Past anything the board cannot move, the same way.
        for (let i = 0; i < 200; i++) {
          const hit = this.obstacles(p.id).filter((o) => overlaps(p.box, o, BOARD.groupGap / 2 - 1));
          if (!hit.length) break;
          if (below) p.box.y = Math.max(...hit.map(bottom)) + BOARD.groupGap;
          else p.box.x = Math.max(...hit.map(right)) + BOARD.groupGap;
        }
        queue.push(p.id);
      }
    }
  }

  /** How far each panel the board moved has gone since it was read: what to send. */
  moves(): Map<string, Point> {
    const out = new Map<string, Point>();
    for (const p of this.panels) {
      const s = this.start.get(p.id)!;
      if (s.x !== p.box.x || s.y !== p.box.y) out.set(p.id, { x: p.box.x - s.x, y: p.box.y - s.y });
    }
    return out;
  }

  box(id: string): Box | undefined {
    const b = this.panels.find((p) => p.id === id)?.box;
    return b ? { ...b } : undefined;
  }
}

/**
 * A whole board laid out at once (organizing a canvas): the panels in their bands, each band left to right in the order
 * given and wrapping once wide, from `at`. Returns each panel's corner.
 */
export function layBoard(panels: Array<{ id: string; role: GroupRole; w: number; h: number }>, at: Point): Map<string, Point> {
  const out = new Map<string, Point>();
  let y = at.y;
  for (const band of [0, 1, 2]) {
    const mine = panels.filter((p) => GROUP_ROLE_INFO[p.role].band === band);
    if (!mine.length) continue;
    let x = at.x;
    let rowH = 0;
    for (const p of mine) {
      if (x > at.x && x + p.w > at.x + BOARD.rowWidth) {
        x = at.x;
        y += rowH + BOARD.groupGap;
        rowH = 0;
      }
      out.set(p.id, { x, y });
      x += p.w + BOARD.groupGap;
      rowH = Math.max(rowH, p.h);
    }
    y += rowH + BOARD.bandGap;
  }
  return out;
}

/**
 * New cards laid out in columns by flow, below whatever is on the canvas already: how the scenario runner builds its
 * test canvases (and how the Director placed everything until r44). Positions given are kept.
 */
export function layoutBelow(
  nodes: Array<{ ref: string; type: string; x?: number; y?: number }>,
  links: Array<Link & { port?: string }>,
  view: { nodes: Array<{ type: string; position: Point; params?: Record<string, unknown> }>; groups?: Array<{ position: Point; size: { height: number } }> },
): Map<string, Point> {
  const rel = flowLayout(
    nodes.map((n) => ({ key: n.ref, ...cardSize(n.type) })),
    links,
  );
  const bottoms = [...view.nodes.map((n) => n.position.y + cardSize(n.type, n.params ?? {}).h), ...(view.groups ?? []).map((g) => g.position.y + g.size.height)];
  const top = bottoms.length ? Math.max(...bottoms) + 120 : BOARD.origin.y;
  const left = view.nodes.length ? Math.min(...view.nodes.map((n) => n.position.x)) : BOARD.origin.x;
  const pos = new Map<string, Point>();
  for (const n of nodes) pos.set(n.ref, n.x !== undefined && n.y !== undefined ? { x: n.x, y: n.y } : { x: left + rel.get(n.ref)!.x, y: top + rel.get(n.ref)!.y });
  return pos;
}
