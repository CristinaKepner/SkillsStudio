import { getMotionAsset, type CharacterActionEvent } from "@dx/previs";

/** Keep authored descriptions first; older library defaults already contain the asset's names. */
export function characterActionLabel(event: Pick<CharacterActionEvent, "description" | "motion">, language: string): string {
  const description = event.description.trim();
  const asset = event.motion && getMotionAsset(event.motion.assetId);
  if (!asset) return description;
  const name = language === "zh" ? asset.nameZh : asset.name;
  const defaults = [asset.name, asset.nameZh, `${asset.nameZh} · ${asset.name}`];
  return !description || defaults.includes(description) ? name : `${description} · ${name}`;
}
