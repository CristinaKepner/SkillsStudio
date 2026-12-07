import { assignNewCharacterColors, type PrevisOperation, type Region, type StageCamera, type StageLight, type StageObject, type Vec3 } from "@dx/previs";

export type PendingPlacement =
  | { kind: "object"; object: StageObject }
  | { kind: "camera"; camera: StageCamera }
  | { kind: "light"; light: StageLight }
  | { kind: "region"; region: Region };
export const PLACEMENT_DRAG_TYPE = "application/x-moss-stage-placement";
export function placementId(pending: PendingPlacement): string {
  switch (pending.kind) {
    case "object": return pending.object.id;
    case "camera": return pending.camera.id;
    case "light": return pending.light.id;
    case "region": return pending.region.id;
  }
}

function numberedCharacterName(base: string, objects: readonly StageObject[]): string {
  const names = new Set(objects.map(object => object.name));
  let number = 1;
  for (const name of names) {
    if (!name.startsWith(`${base} `)) continue;
    const suffix = Number(name.slice(base.length + 1));
    if (Number.isSafeInteger(suffix) && suffix >= number && suffix < Number.MAX_SAFE_INTEGER) number = suffix + 1;
  }
  while (names.has(`${base} ${number}`)) number++;
  return `${base} ${number}`;
}

/** Position a fresh entity and number new characters against the current scene. */
export function placementOperations(pending: PendingPlacement, point: Vec3, objects: readonly StageObject[] = []): PrevisOperation[] {
  if (!point.every(Number.isFinite)) throw new Error("Invalid placement point");
  const item = structuredClone(pending);
  const translated = (value: Vec3, delta: Vec3): Vec3 => value.map((n, i) => n + delta[i]!) as Vec3;
  if (item.kind === "object") {
    if (item.object.kind === "character") {
      item.object.name = numberedCharacterName(item.object.name, objects);
      assignNewCharacterColors([item.object], objects);
    }
    item.object.transform.position = [point[0], point[1] + item.object.transform.position[1], point[2]];
    return [{ op: "object.add", object: item.object }];
  }
  if (item.kind === "region") {
    const region = item.region;
    const xs = region.vertices.map(v => v[0]), zs = region.vertices.map(v => v[1]);
    const x = (Math.min(...xs) + Math.max(...xs)) / 2, z = (Math.min(...zs) + Math.max(...zs)) / 2;
    region.vertices = region.vertices.map(v => [v[0] + point[0] - x, v[1] + point[2] - z]);
    region.minY += point[1]; region.maxY += point[1];
    return [{ op: "region.add", region }];
  }
  const rig = item.kind === "camera" ? item.camera : item.light;
  const delta: Vec3 = [point[0] - rig.position[0], point[1], point[2] - rig.position[2]];
  rig.position = translated(rig.position, delta); rig.target = translated(rig.target, delta);
  if (item.kind === "light") return [{ op: "light.add", light: item.light }];
  for (const field of ["from", "to", "center"] as const) {
    const value = item.camera.motion[field];
    if (value) item.camera.motion[field] = translated(value, delta);
  }
  if (item.camera.motion.keyframes) item.camera.motion.keyframes = item.camera.motion.keyframes.map(key => ({
    ...key, position: translated(key.position, delta), target: translated(key.target, delta),
  }));
  return [{ op: "camera.add", camera: item.camera }];
}

export function validPlacementDrag(value: string, pending: PendingPlacement | null | undefined, sceneId: string): boolean {
  if (!pending) return false;
  try {
    const data = JSON.parse(value);
    return data?.id === placementId(pending) && data?.sceneId === sceneId;
  } catch { return false; }
}
