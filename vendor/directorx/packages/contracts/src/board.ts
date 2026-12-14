import type { L10n } from "./nodes";

const l = (en: string, zh: string): L10n => ({ en, zh });

/** The canvas palette's swatches by id (group panels, Settings › Canvas): the names colours are given by. */
export const SWATCH_IDS = ["rose", "coral", "amber", "citron", "leaf", "jade", "teal", "sky", "azure", "violet", "orchid", "peony", "slate"] as const;
export type SwatchId = (typeof SWATCH_IDS)[number];

/**
 * What a group is for (r44), so the board knows where it goes. The board lays the groups out in three bands, top to
 * bottom: what many shots share (the brief, the look, characters, products, places, voices), the scenes in story order,
 * and the edit. A group the person made has no role until one is given; the board goes around it.
 */
export const GROUP_ROLES = ["brief", "look", "character", "product", "place", "sound", "scene", "edit", "other"] as const;
export type GroupRole = (typeof GROUP_ROLES)[number];

export const GROUP_ROLE_INFO: Record<GroupRole, { band: 0 | 1 | 2; colors: readonly SwatchId[]; title: L10n; holds: string }> = {
  brief: { band: 0, colors: ["slate"], title: l("Brief", "资料"), holds: "the words the film starts from: the brief, the script, a shot list" },
  look: { band: 0, colors: ["violet"], title: l("Look", "风格"), holds: "the look every picture and shot shares: its words, its reference pictures" },
  character: { band: 0, colors: ["coral", "peony", "rose"], title: l("Character", "角色"), holds: "one character: who they are, their pictures, their three-view, their voice" },
  product: { band: 0, colors: ["amber", "citron"], title: l("Product", "产品"), holds: "one product: its pictures and its three-view" },
  place: { band: 0, colors: ["leaf", "jade"], title: l("Place", "场景"), holds: "one place: its words and pictures" },
  sound: { band: 0, colors: ["teal"], title: l("Sound", "声音"), holds: "voices and sound shared across the film: designed voices, reading guides, music" },
  scene: { band: 1, colors: ["sky", "azure"], title: l("Scene", "分场"), holds: "one scene (or one shot): its prompts, keyframes and shots, its lines, voice-overs and lengths" },
  edit: { band: 2, colors: ["citron"], title: l("Edit", "剪辑"), holds: "the film's segments on the timeline, laid out as the timeline is" },
  other: { band: 1, colors: ["orchid"], title: l("Other", "其他"), holds: "anything else" },
};
