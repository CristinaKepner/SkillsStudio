import { createMotionEvent, getMotionAsset, isMotionCompatibleCharacter, listMotionAssets, type PrevisOperation, type SceneDocument } from "@dx/previs";
import { shotLayout, snapTimelineTime, timelineLastFrame, type TimelineClock } from "./timeline-model";

export const MOTION_DRAG_TYPE = "application/x-moss-character-motion";
const ASSET_TYPE = "application/x-moss-motion-asset-";
const assetType = (assetId: string) => ASSET_TYPE + encodeURIComponent(assetId).toLowerCase();
export interface MotionDragPayload { version: 1; sceneId: string; revision: number; characterId: string; assetId: string }
export type MotionDropError = "invalid" | "stale" | "character" | "range" | "overlap";
export class MotionDropFailure extends Error {
  constructor(readonly reason: MotionDropError) { super(reason); }
}
export interface MotionPlacement { sourceUs: number; displayUs: number; displayDurationUs: number; assetId: string; objectId: string }

/** Only the public asset identity is exposed in dragover's protected store; full context is read at drop. */
export function writeMotionDrag(transfer: Pick<DataTransfer, "setData" | "effectAllowed">, payload: MotionDragPayload): void {
  transfer.setData(MOTION_DRAG_TYPE, JSON.stringify(payload));
  transfer.setData(assetType(payload.assetId), "");
  transfer.effectAllowed = "copy";
}
export function motionDragAsset(types: readonly string[]): string | undefined {
  if (!types.includes(MOTION_DRAG_TYPE)) return undefined;
  return listMotionAssets().find(asset => types.includes(assetType(asset.id)))?.id;
}
export function readMotionDrag(transfer: Pick<DataTransfer, "getData">): MotionDragPayload {
  try {
    const raw = transfer.getData(MOTION_DRAG_TYPE);
    if (!raw || raw.length > 2048) throw new Error();
    const value = JSON.parse(raw) as MotionDragPayload;
    if (!value || value.version !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
      ![value.sceneId, value.characterId, value.assetId].every(item => typeof item === "string" && item.length > 0 && item.length <= 128) ||
      !getMotionAsset(value.assetId) || Object.keys(value).some(key => !["version", "sceneId", "revision", "characterId", "assetId"].includes(key))) throw new Error();
    return value;
  } catch { throw new MotionDropFailure("invalid"); }
}

/** Source time is authoritative. A program occurrence maps through that shot's trim and speed. */
export function motionPlacement(scene: SceneDocument, assetId: string, objectId: string, atUs: number, clock: TimelineClock): MotionPlacement {
  const asset = getMotionAsset(assetId), object = scene.objects.find(item => item.id === objectId);
  if (!asset) throw new MotionDropFailure("invalid");
  if (!object || !isMotionCompatibleCharacter(object)) throw new MotionDropFailure("character");
  if (!Number.isFinite(atUs) || atUs < 0 || atUs > 86_400_000_000) throw new MotionDropFailure("range");
  const fps = scene.exportSettings.fps;
  let sourceUs = snapTimelineTime(atUs, fps), displayUs = sourceUs, displayDurationUs = asset.durationUs;
  if (clock === "program" && scene.shots.length) {
    const layout = shotLayout(scene), total = layout.at(-1)!.startUs + layout.at(-1)!.durationUs;
    if (atUs > total) throw new MotionDropFailure("range");
    const frame = Math.min(timelineLastFrame(total, fps, "program"), Math.round(atUs * fps / 1e6));
    displayUs = frame * 1e6 / fps;
    const occurrence = layout.find(item => displayUs >= item.startUs && displayUs < item.startUs + item.durationUs);
    if (!occurrence) throw new MotionDropFailure("range");
    const { shot, startUs } = occurrence;
    let first = Math.ceil(shot.inUs * fps / 1e6), last = Math.ceil(shot.outUs * fps / 1e6) - 1;
    // Keys use rounded integer microseconds, including rates such as 30 fps (33,333.333... us).
    if (first > 0 && Math.round((first - 1) * 1e6 / fps) >= shot.inUs) first--;
    if (Math.round(last * 1e6 / fps) >= shot.outUs) last--;
    if (last < first) throw new MotionDropFailure("range");
    sourceUs = Math.round(Math.max(first, Math.min(last, Math.round((shot.inUs + (displayUs - startUs) * shot.speed) * fps / 1e6))) * 1e6 / fps);
    displayUs = startUs + (sourceUs - shot.inUs) / shot.speed;
    displayDurationUs = Math.min(asset.durationUs, shot.outUs - sourceUs) / shot.speed;
  }
  if (sourceUs + asset.durationUs > 86_400_000_000) throw new MotionDropFailure("range");
  if ((object.actionEvents ?? []).some(event => event.motion && sourceUs < event.endUs && sourceUs + asset.durationUs > event.startUs))
    throw new MotionDropFailure("overlap");
  return { sourceUs, displayUs, displayDurationUs, assetId, objectId };
}
export function motionDropOperation(scene: SceneDocument, payload: MotionDragPayload, objectId: string, atUs: number, clock: TimelineClock) {
  if (payload.sceneId !== scene.sceneId || payload.revision !== scene.revision) throw new MotionDropFailure("stale");
  const source = scene.objects.find(item => item.id === payload.characterId);
  if (!source || !isMotionCompatibleCharacter(source)) throw new MotionDropFailure("character");
  const placement = motionPlacement(scene, payload.assetId, objectId, atUs, clock);
  const event = createMotionEvent(payload.assetId, placement.sourceUs);
  const operation: PrevisOperation = { op: "actionEvent.add", objectId, event };
  return { placement, event, operation };
}
