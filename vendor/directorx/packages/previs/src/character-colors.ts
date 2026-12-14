import type { StageObject } from "./types";

const PALETTE = ["#5b8fd6", "#c66d63", "#6b9f64", "#bc923f", "#9177bd", "#4b9999", "#bc6b95", "#a58260"];
const hash = (id: string) => {
  let value = 2166136261;
  for (let i = 0; i < id.length; i++) value = Math.imul(value ^ id.charCodeAt(i), 16777619);
  return value >>> 0;
};

function isNeutral(color: string): boolean {
  const channels = [1, 3, 5].map(start => Number.parseInt(color.slice(start, start + 2), 16));
  return Math.max(...channels) - Math.min(...channels) <= 24;
}

function hueColor(hue: number): string {
  const channel = (offset: number) => {
    const k = (offset + hue / 30) % 12;
    return Math.round(255 * (0.52 - 0.29 * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** Identity colors shared by people, paths, action tracks, clean previews and final output.
 * Legacy neutral whitebox colors opt into the palette; explicit chromatic colors stay authored.
 * Sorting by stable ID makes automatic collision resolution independent of scene/object ordering. */
export function characterColors(objects: readonly StageObject[]): Record<string, string> {
  const result: Record<string, string> = Object.create(null);
  const characters = objects.filter(object => object.kind === "character")
    .toSorted((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const used = new Set<string>();
  for (const character of characters) {
    if (character.color && !isNeutral(character.color)) {
      result[character.id] = character.color.toLowerCase();
      used.add(result[character.id]!);
    }
  }
  for (const character of characters) {
    if (result[character.id]) continue;
    const value = hash(character.id);
    let chosen: string | undefined;
    for (let offset = 0; offset < PALETTE.length; offset++) {
      const candidate = PALETTE[(value + offset) % PALETTE.length]!;
      if (!used.has(candidate)) { chosen = candidate; break; }
    }
    for (let offset = 0; !chosen; offset++) {
      const candidate = hueColor((value / 4294967296 * 360 + offset * 137.508) % 360);
      if (!used.has(candidate)) chosen = candidate;
    }
    result[character.id] = chosen;
    used.add(chosen);
  }
  return result;
}

// Weight RGB channel differences so that lightness changes in green count more than in blue.
function nearestDistanceSquared(rgb: number, used: readonly number[]) {
  let nearest = Infinity;
  for (const other of used) {
    const dr = (rgb >> 16) - (other >> 16);
    const dg = ((rgb >> 8) & 255) - ((other >> 8) & 255);
    const db = (rgb & 255) - (other & 255);
    nearest = Math.min(nearest, 3 * dr * dr + 4 * dg * dg + 2 * db * db);
  }
  return nearest;
}

const rgbValue = (color: string) => Number.parseInt(color.slice(1), 16);
const minSeparationSquared = 70 ** 2;

function nextCastColor(used: readonly number[]): string {
  let best = PALETTE[0]!, distance = -1;
  const consider = (color: string) => {
    const score = nearestDistanceSquared(rgbValue(color), used);
    if (score > distance) { best = color; distance = score; }
  };
  for (const swatch of PALETTE) consider(swatch);
  if (distance >= minSeparationSquared) return best;

  // Sample more hues for a large cast or when suggested colors crowd the standard swatches.
  // The odd multiplier visits the full RGB space. Only sample unused, mid-tone colors.
  let samples = 0;
  const taken = new Set(used);
  for (let i = used.length * 32; samples < 32; i++) {
    const rgb = Math.imul(i, 0x9e3779) & 0xffffff;
    const r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255;
    const min = Math.min(r, g, b), max = Math.max(r, g, b);
    if (taken.has(rgb) || min < 48 || max > 222 || max - min < 64) continue;
    consider(`#${rgb.toString(16).padStart(6, "0")}`);
    samples++;
  }
  return best;
}

/** Assign once at creation so shot cuts, LOD changes and later cast edits preserve identity. */
export function assignNewCharacterColors(actors: readonly StageObject[], existing: readonly StageObject[] = []) {
  const used = Object.values(characterColors(existing)).map(rgbValue);
  const automatic: StageObject[] = [];
  // Reserve distinguishable authored suggestions before filling the rest of the cast.
  for (const actor of actors) {
    const color = actor.color?.toLowerCase();
    if (color && !isNeutral(color) && nearestDistanceSquared(rgbValue(color), used) >= minSeparationSquared) {
      actor.color = color;
      used.push(rgbValue(color));
    } else {
      automatic.push(actor);
    }
  }
  for (const actor of automatic) {
    actor.color = nextCastColor(used);
    used.push(rgbValue(actor.color));
  }
}
