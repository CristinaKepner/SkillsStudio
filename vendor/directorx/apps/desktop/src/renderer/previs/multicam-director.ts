import * as THREE from "three";
import { evaluateScene, newPrevisId, sceneDurationUs, sceneShotAt, terrainObjectKind, type CutStyle, type EvaluatedScene, type MulticamEdition, type SceneDocument, type StageMeshData, type Vec3 } from "@dx/previs";
import { applyCamera, ProgramProjection } from "./projection";

export const cutStyles = {
  balanced: { zh: "均衡", en: "Balanced", min: 2, max: 5, close: .34 },
  fast: { zh: "快节奏", en: "Fast", min: .85, max: 2.2, close: .46 },
  calm: { zh: "舒缓", en: "Calm", min: 4, max: 9, close: .25 },
  reaction: { zh: "反应", en: "Reaction", min: 1.35, max: 3.8, close: .45 },
} as const;

type Angle = { id: string; group: number; speaker: number; reaction: number; coverage: number; size: number; bearing: number; side: number };
type Sample = { timeUs: number; angles: Angle[] };
const V = (point: Vec3) => new THREE.Vector3(...point);

function cameraSample(scene: SceneDocument, frame: EvaluatedScene, projection: ProgramProjection, cameraIds: ReadonlySet<string>): Sample {
  const clip = scene.dialogue?.filter(c => c.objectId && c.startUs <= frame.timeUs && frame.timeUs < c.startUs + c.durationUs).sort((a, b) => b.startUs - a.startUs)[0];
  const actors = frame.objects.filter(o => o.visible && o.kind === "character").sort((a, b) =>
    Number(b.id === clip?.objectId || b.id === clip?.partnerId) - Number(a.id === clip?.objectId || a.id === clip?.partnerId));
  const focus = V(frame.cameras[0]?.target ?? [0, 0, 0]);
  const props = actors.length ? [] : frame.objects.filter(o => o.visible && o.kind !== "group" && o.kind !== "ground" && !terrainObjectKind(scene, o))
    .sort((a, b) => V(a.world.position).distanceToSquared(focus) - V(b.world.position).distanceToSquared(focus));
  const subjects = (actors.length ? actors : props).slice(0, 8).map(o => {
    if (o.kind !== "character" && projection.instances.has(o.id)) {
      const box = new THREE.Box3().setFromObject(projection.instances.get(o.id)!), chest = box.getCenter(new THREE.Vector3());
      return { id: o.id, head: new THREE.Vector3(chest.x, chest.y + (box.max.y - chest.y) * .65, chest.z), chest, height: box.max.y - box.min.y };
    }
    const head = o.joints.find(j => j.id === "head")?.position ?? o.world.position;
    const chest = o.joints.find(j => j.id === "torso")?.position ?? o.world.position;
    return { id: o.id, head: V(head), chest: V(chest), height: o.kind === "character" ? 1.7 * o.world.scale[1] : o.size[1] * o.world.scale[1] };
  });
  const solids: { id: string; root: THREE.Object3D; box: THREE.Box3 }[] = [];
  for (const o of frame.objects) {
    if (!o.visible || o.kind === "group") continue;
    const root = projection.instances.get(o.id);
    if (root) solids.push({ id: o.id, root, box: new THREE.Box3().setFromObject(root) });
  }
  const center = subjects.length ? subjects.reduce((v, s) => v.add(s.chest), new THREE.Vector3()).multiplyScalar(1 / subjects.length)
    : V(frame.cameras[0]?.target ?? [0, 0, 0]);
  const axis = subjects[1]?.chest.clone().sub(subjects[0]!.chest);
  const cam = new THREE.PerspectiveCamera(), ray = new THREE.Raycaster(), aspect = scene.exportSettings.width / scene.exportSettings.height;
  const angles = frame.cameras.filter(c => cameraIds.has(c.id)).map(c => {
    applyCamera(cam, c, aspect);
    let group = 0, speaker = 0, reaction = 0, seen = 0, size = 0;
    function visible(point: THREE.Vector3, id: string) {
      const local = point.clone().applyMatrix4(cam.matrixWorldInverse), ndc = point.clone().project(cam);
      if (-local.z <= cam.near || -local.z >= cam.far || Math.abs(ndc.x) > 1 || Math.abs(ndc.y) > 1) return 0;
      const line = point.clone().sub(cam.position); ray.set(cam.position, line.clone().normalize()); ray.far = Math.max(0, line.length() - .025);
      for (const solid of solids) {
        if (solid.id === id || !ray.ray.intersectsBox(solid.box)) continue;
        const hits = ray.intersectObject(solid.root, true);
        if (hits.some(hit => {
          const materials = (hit.object as THREE.Mesh).material;
          const material = Array.isArray(materials) ? materials[hit.face?.materialIndex ?? 0] : materials;
          return !material || (material.visible && material.opacity > .35);
        })) return 0;
      }
      return 1 - .27 * Math.abs(ndc.x) - .18 * Math.abs(ndc.y);
    }
    for (const s of subjects) {
      const framing = .6 * visible(s.head, s.id) + .4 * visible(s.chest, s.id);
      if (!framing) continue;
      const depth = -s.chest.clone().applyMatrix4(cam.matrixWorldInverse).z;
      const screenHeight = s.height / Math.max(.01, 2 * depth * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)));
      group += framing; seen++; size += Math.min(1.5, screenHeight);
      const emphasis = framing * (.35 + 1.6 * Math.min(1, screenHeight));
      if (s.id === clip?.objectId) speaker = emphasis;
      if (clip && (s.id === clip.partnerId || (!clip.partnerId && s.id !== clip.objectId))) reaction = Math.max(reaction, emphasis);
    }
    const relative = cam.position.clone().sub(center);
    const side = axis ? Math.sign(axis.x * relative.z - axis.z * relative.x) : 0;
    return { id: c.id, group: group / Math.max(1, subjects.length), coverage: seen / Math.max(1, subjects.length), speaker, reaction,
      size: seen ? size / seen : 0, bearing: Math.atan2(relative.x, relative.z), side };
  });
  return { timeUs: frame.timeUs, angles };
}

function direct(samples: Sample[], endUs: number, style: CutStyle, language: string): MulticamEdition {
  const spec = cutStyles[style], segments: MulticamEdition["segments"] = [];
  for (const { timeUs, angles } of samples) {
    const current = segments.at(-1), old = angles.find(c => c.id === current?.cameraId);
    const elapsed = (timeUs - (current?.startUs ?? 0)) / 1e6;
    if (old && old.coverage > 0 && elapsed < spec.min) continue;
    const dialogue = angles.some(c => c.speaker > 0 || c.reaction > 0);
    const groupWeight = dialogue ? { balanced: .7, fast: .5, calm: 1.55, reaction: .4 }[style] : 1.6;
    const score = (angle: Angle) => {
      const priority = style === "reaction" ? angle.reaction * 1.2 + angle.speaker * .15 : angle.speaker * .95;
      const framing = angle.coverage ? Math.max(0, 1 - Math.abs(angle.size - spec.close) * 1.5) : 0;
      let result = angle.group * groupWeight + priority + framing * .55;
      if (old && current) {
        if (angle.id === current.cameraId) result += elapsed < spec.max ? .3 : -.7;
        else {
          const turn = Math.acos(Math.max(-1, Math.min(1, Math.cos(angle.bearing - old.bearing))));
          if (turn < Math.PI / 6 && Math.abs(angle.size - old.size) < .15) result -= .5;
          if (old.side && angle.side && old.side !== angle.side) result -= .8;
        }
      }
      return result;
    };
    const preferred = angles.reduce((best, c) => score(c) > score(best) ? c : best, angles[0]!);
    if (current && (!preferred.coverage || preferred.id === current.cameraId)) continue;
    if (current) current.endUs = timeUs;
    segments.push({ cameraId: preferred.id, startUs: timeUs, endUs });
  }
  return { id: newPrevisId(), name: language === "zh" ? spec.zh : spec.en, style, segments };
}

export async function generateMulticam(scene: SceneDocument, meshes: ReadonlyMap<string, StageMeshData> | undefined,
  ids: string[], language: string, signal: AbortSignal, progress: (value: number) => void): Promise<MulticamEdition[]> {
  const cameraIds = new Set(ids.filter(id => scene.cameras.some(c => c.id === id)));
  if (cameraIds.size < 2) throw new Error("至少选择两个机位 / Select at least two cameras");
  const end = sceneDurationUs(scene), fps = scene.exportSettings.fps;
  const times = new Set<number>([0]), snap = (t: number) => Math.round(Math.round(t * fps / 1e6) * 1e6 / fps);
  const step = Math.max(.5e6, end / 100);
  for (let t = step; t < end; t += step) if (snap(t) < end) times.add(snap(t));
  const beats = [...(scene.dialogue ?? []).flatMap(c => [c.startUs, c.startUs + c.durationUs]), ...scene.planning.beats.map(b => b.timeUs),
    ...scene.objects.flatMap(o => (o.actionEvents ?? []).map(e => e.startUs))].filter(t => t > 0 && snap(t) < end).sort((a, b) => a - b);
  for (let i = 0; i < beats.length; i += Math.max(1, Math.ceil(beats.length / 100))) times.add(snap(beats[i]!));
  const sorted = [...times].sort((a, b) => a - b), samples: Sample[] = [], projection = new ProgramProjection();
  try {
    projection.setMeshes(meshes, scene);
    for (const t of sorted) {
      signal.throwIfAborted();
      const frame = evaluateScene(scene, t); projection.update(frame); projection.scene.updateMatrixWorld(true);
      samples.push(cameraSample(scene, frame, projection, cameraIds)); progress(samples.length / sorted.length);
      await new Promise(resolve => setTimeout(resolve, 0));
    }
    signal.throwIfAborted();
    return (Object.keys(cutStyles) as CutStyle[]).map(style => direct(samples, end, style, language));
  } finally { projection.dispose(); }
}

export { sceneFromEdition } from "@dx/previs";

export function originalEdition(scene: SceneDocument, name: string): MulticamEdition {
  const end = sceneDurationUs(scene), times = [...new Set([0, ...scene.shots.flatMap(s => [s.inUs, s.outUs])])].filter(t => t < end).sort((a, b) => a - b);
  const segments: MulticamEdition["segments"] = [];
  for (const [i, t] of times.entries()) {
    const cameraId = sceneShotAt(scene, t)?.cameraId ?? scene.cameras[0]!.id, next = times[i + 1] ?? end;
    const last = segments.at(-1);
    if (last?.cameraId === cameraId) last.endUs = next; else segments.push({ startUs: t, endUs: next, cameraId });
  }
  return { id: newPrevisId(), name, style: "balanced", segments };
}
