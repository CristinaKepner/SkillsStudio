import * as THREE from "three";
import { evaluateScene, MAX_POSITION_PATH_POINTS, type SceneDocument, type StageMeshData, type TransformKeyframe, type Vec3 } from "@dx/previs";
import { assertStaticContact, assertStaticSurfaceParent, assertSurfaceRouteClear, movingSurfaceIds, pickPathSurface,
  surfaceBodyBounds, surfaceRoot, type SurfacePoint } from "./surface-path";

export interface PathKeyMoveResult { keyframes: TransformKeyframe[]; position: Vec3; contact: Vec3 }
export interface PathKeyMoveContext {
  objectId: string; timeUs: number; revision: number;
  movingIds: Set<string>; bounds: THREE.Box3;
  move(surface: SurfacePoint, meshes: THREE.Mesh[]): PathKeyMoveResult;
}
const vector = (point: Vec3) => new THREE.Vector3().fromArray(point);
const tuple = (point: THREE.Vector3) => point.toArray() as Vec3;
const distance = (a: Vec3, b: Vec3) => vector(a).distanceTo(vector(b));

/** A drag session is immutable and caches expensive body/animation bounds once. */
export function createPathKeyMove(source: SceneDocument, objectId: string, timeUs: number,
  meshes?: ReadonlyMap<string, StageMeshData>): PathKeyMoveContext {
  const scene = structuredClone(source), object = scene.objects.find(item => item.id === objectId);
  if (!object) throw new Error("对象已不存在 / Object no longer exists");
  if (object.binding) throw new Error("请先解除道具绑定再移动动线点 / Unbind the prop before moving path points");
  assertStaticSurfaceParent(scene, objectId);
  const original = object.keyframes.find(key => key.timeUs === timeUs && key.position);
  if (!original) throw new Error("位置关键帧已不存在 / Position keyframe no longer exists");
  const positions: TransformKeyframe[] = object.keyframes.filter(key => key.position).sort((a, b) => a.timeUs - b.timeUs);
  if (positions[0]!.timeUs !== 0) positions.unshift({ timeUs: 0, position: [...object.transform.position] });
  const index = positions.findIndex(key => key.timeUs === timeUs);
  const previous = positions[index - 1], following = positions[index + 1];
  const endUs = Math.max(timeUs, ...scene.objects.flatMap(item => [...item.keyframes.map(key => key.timeUs),
    ...(item.poseKeyframes ?? []).map(key => key.timeUs), ...(item.actionEvents ?? []).map(event => event.endUs)]));
  const bounds = surfaceBodyBounds(scene, objectId, 0, endUs, meshes), movingIds = movingSurfaceIds(scene, objectId);
  const parent = object.parentId ? evaluateScene(scene, timeUs).objects.find(item => item.id === object.parentId) : null;
  const world = parent ? new THREE.Matrix4().fromArray(parent.worldMatrix) : new THREE.Matrix4();
  if (Math.abs(world.determinant()) < 1e-10) throw new Error("父对象缩放为零，无法移动动线点 / Cannot move through a zero-scale parent");
  const inverse = world.clone().invert();
  const toWorld = (point: Vec3) => tuple(vector(point).applyMatrix4(world));
  const toLocal = (point: Vec3) => tuple(vector(point).applyMatrix4(inverse));
  const oldPosition = toWorld(original.position!);
  const oldContact = original.positionContact ? toWorld(original.positionContact.point) : null;
  const oldNormal = original.positionContact?.normal
    ? vector(original.positionContact.normal).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(world)) : null;
  const endpointContact = (key: TransformKeyframe): Vec3 => toWorld(key.positionContact?.point ?? key.position!);

  return {
    objectId, timeUs, revision: scene.revision, movingIds, bounds,
    move(surface, meshes) {
      if (!surface.point.every(Number.isFinite) || !surface.normal.every(Number.isFinite) || Math.abs(Math.hypot(...surface.normal) - 1) > 1e-5)
        throw new Error("无效的表面落点 / Invalid surface point");
      if (surface.objectId && movingIds.has(surface.objectId)) throw new Error("不能将动线点放到对象自身 / Cannot place a path point on its own object");
      assertStaticContact(scene, surface);
      // The initial anchor of an older surface stroke can have a contact but no
      // normal. A coplanar target supplies that missing orientation without
      // guessing it from root-contact (which can point inward for offset groups).
      const referenceNormal = oldNormal ?? (oldContact &&
        Math.abs(vector(surface.normal).dot(vector(surface.point).sub(vector(oldContact)))) < 0.025 ? vector(surface.normal) : null);
      // Moving between faces changes the route's topology. Preserve its authored
      // shape and ask for replanning instead of silently cutting a wall corner.
      if (referenceNormal && oldContact && (referenceNormal.dot(vector(surface.normal)) < 0.995 ||
        Math.abs(referenceNormal.dot(vector(surface.point).sub(vector(oldContact)))) > 0.025))
        throw new Error("请沿当前表面移动定位点；跨越墙角或换面请重新规划这段动线 / Move along this surface; replan to cross corners or change surfaces");
      const position = surfaceRoot(surface, bounds), contact: Vec3 = [...surface.point];
      const rootDelta = vector(position).sub(vector(oldPosition));
      const contactDelta = vector(contact).sub(vector(oldContact ?? oldPosition));
      const keys = structuredClone(object.keyframes), moved = keys.find(key => key.timeUs === timeUs)!;
      moved.position = toLocal(position);
      moved.positionContact = { point: toLocal(contact), normal: tuple(vector(surface.normal)
        .applyMatrix3(new THREE.Matrix3().setFromMatrix4(world).transpose()).normalize()) };

      const deform = (a: TransformKeyframe, b: TransformKeyframe, moveEnd: boolean) => {
        const roots = [a.position!, ...(b.positionPath ?? []), b.position!].map(toWorld);
        const contacts = [endpointContact(a), ...(b.positionContact?.path ?? b.positionPath ?? []).map(toWorld), endpointContact(b)];
        const hasContacts = !!original.positionContact && !!b.positionContact;
        // Freeze earlier faces at their boundary. Only the contiguous planar run
        // next to the moved key bends, preserving all other freehand turns.
        const inPlane = (point: Vec3) => !oldContact || !referenceNormal || Math.abs(referenceNormal.dot(vector(point).sub(vector(oldContact)))) < 0.025;
        let first = 0, last = roots.length - 1;
        if (hasContacts && moveEnd) {
          first = last;
          while (first > 0 && inPlane(contacts[first - 1]!)) first--;
        } else if (hasContacts) {
          last = 0;
          while (last + 1 < roots.length && inPlane(contacts[last + 1]!)) last++;
        }
        const lengths = [0];
        for (let i = first + 1; i <= last; i++) lengths.push(lengths.at(-1)! + distance(roots[i - 1]!, roots[i]!));
        const total = lengths.at(-1)!;
        for (let i = first; i <= last; i++) {
          const fraction = total > 1e-10 ? lengths[i - first]! / total : (i - first) / Math.max(1, last - first);
          const weight = moveEnd ? (i === last ? 1 : fraction) : (i === first ? 1 : 1 - fraction);
          if (weight <= 1e-10) continue;
          roots[i] = tuple(vector(roots[i]!).addScaledVector(rootDelta, weight));
          contacts[i] = tuple(vector(contacts[i]!).addScaledVector(contactDelta, weight));
          if (hasContacts && i > 0 && i < roots.length - 1) {
            const normal = vector(surface.normal), candidate = vector(contacts[i]!);
            const hit = pickPathSurface(new THREE.Raycaster(candidate.clone().addScaledVector(normal, 0.04), normal.clone().negate(), 0, 0.08), meshes);
            const virtualFloor = !surface.mesh && Math.abs(normal.y - 1) < 1e-6 && Math.abs(candidate.y) < 0.025;
            if (!virtualFloor && (!hit?.mesh || hit.point.some((value, axis) => Math.abs(value - contacts[i]![axis]!) > 0.025)
              || vector(hit.normal).dot(normal) < 0.995))
              throw new Error("移动后曲线会离开表面，请缩小移动范围或重新规划 / The adjusted curve leaves its surface; move less or replan");
            if (hit?.mesh) {
              assertStaticContact(scene, hit);
              contacts[i] = [...hit.point]; roots[i] = surfaceRoot(hit, bounds);
            }
          }
        }
        if (moveEnd) { roots[roots.length - 1] = [...position]; contacts[contacts.length - 1] = [...contact]; }
        else { roots[0] = [...position]; contacts[0] = [...contact]; }
        if (roots.length > MAX_POSITION_PATH_POINTS + 2) throw new Error("动线段过长 / Path segment is too long");
        try { assertSurfaceRouteClear(roots, bounds, meshes); }
        catch (error) {
          // A legacy route can already have its neighboring key inside the
          // ground/geometry. Explain that repair instead of blaming this drag;
          // never relocate the untouched key or weaken the collision check.
          const neighbor = moveEnd ? roots[0]! : roots.at(-1)!;
          try { assertSurfaceRouteClear([neighbor, neighbor], bounds, meshes); }
          catch {
            throw new Error("相邻定位点已与场景模型重叠，请先调整相邻点或重新规划这段动线 / An adjacent path point already overlaps scene geometry; adjust it or replan this segment");
          }
          throw error;
        }
        const destination = keys.find(key => key.timeUs === b.timeUs)!;
        if (b.positionPath !== undefined) destination.positionPath = roots.slice(1, -1).map(toLocal);
        if (moveEnd || b.positionContact || b.positionPath !== undefined) {
          destination.positionContact ??= { point: toLocal(contacts.at(-1)!) };
          destination.positionContact.point = toLocal(contacts.at(-1)!);
          if (b.positionPath !== undefined) destination.positionContact.path = contacts.slice(1, -1).map(toLocal);
        }
      };
      // A newly placed endpoint must be free of every obstacle, even if an old
      // authored endpoint had an overlap that ordinary planning could move out of.
      assertSurfaceRouteClear([position, position], bounds, meshes);
      if (previous) deform(previous, original, true);
      if (following) deform(original, following, false);
      return { keyframes: keys, position, contact };
    },
  };
}
