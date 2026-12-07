import type { EvaluatedObject, SceneDocument, Vec3 } from "./types";
import { capsuleMeshDepth, capsuleSolidContact, type Capsule } from "./geometry";
import {
  add,
  closestSegmentPoints,
  distance,
  localPoint,
  maximumScale,
  mix,
  mul,
  normalize,
  sub,
  worldPoint,
} from "./math";
import { evaluateScene, sceneDurationUs, whiteModelShotAt } from "./evaluate";
import { ensure } from "./validate";
import type { StageMeshData } from "./mesh-assets";
import { getPropMesh } from "./prop-library";
import { armTorsoCapsules, inspectArmSelfPenetrations, supportsArmSelfPenetration } from "./self-penetration";

export type PenetrationCollisionScope = "external" | "self" | "all";
export interface PenetrationScanOptions {
  startUs: number;
  endUs: number;
  shotId?: string;
  actorIds?: string[];
  otherIds?: string[];
  collisionScope?: PenetrationCollisionScope;
  minDepthM?: number;
  maxResults?: number;
}
export interface PenetrationEvent {
  kind: "actor-actor" | "actor-set" | "actor-self";
  characterId: string;
  characterName: string;
  objectId: string;
  objectName: string;
  shotId?: string;
  part: string;
  otherPart?: string;
  /** Point on the actor proxy's centreline, or its midpoint for mesh tests. */
  worldPoint: Vec3;
  severity: "major" | "review";
  peakDepthM: number;
  peakFrame: number;
  peakTimeUs: number;
  startFrame: number;
  endFrame: number;
  startUs: number;
  endUs: number;
}

type Bounds = { min: Vec3; max: Vec3 };
type BodyPart = Capsule & Bounds;
const axes = [0, 1, 2] as const;

function part(name: string, a: Vec3, b: Vec3, radius: number): BodyPart {
  return {
    part: name,
    a,
    b,
    radius,
    min: axes.map((i) => Math.min(a[i], b[i]) - radius) as Vec3,
    max: axes.map((i) => Math.max(a[i], b[i]) + radius) as Vec3,
  };
}
function overlaps(a: Bounds, b: Bounds) {
  return axes.every((i) => a.min[i] <= b.max[i] && b.min[i] <= a.max[i]);
}
function objectBounds(o: EvaluatedObject): Bounds {
  const m = o.worldMatrix;
  const extent = axes.map(
    (i) => 0.5 * (Math.abs(m[i]!) * o.size[0] + Math.abs(m[i + 4]!) * o.size[1] + Math.abs(m[i + 8]!) * o.size[2]),
  );
  return {
    min: axes.map((i) => o.world.position[i] - extent[i]!) as Vec3,
    max: axes.map((i) => o.world.position[i] + extent[i]!) as Vec3,
  };
}

/** Capsule envelopes of the displayed tier. Flat caps and ellipsoids are approximated;
 * the L2 bind mesh is retargeted in the renderer, so joint envelopes are estimates. */
function body(actor: EvaluatedObject): BodyPart[] {
  const parts: BodyPart[] = [];
  const scale = maximumScale(actor.world);
  const world = (p: Vec3) => worldPoint(p, actor.world);
  const addPart = (name: string, a: Vec3, b: Vec3, radius: number) => parts.push(part(name, a, b, radius * scale));
  if (actor.whiteModelTier === "L0") {
    addPart("torso", world([0, 0.23, 0]), world([0, 1.29, 0]), 0.23);
    const head = world([0, 1.65, 0.04]);
    addPart("head", head, head, 0.15);
    return parts;
  }
  const joints = new Map(actor.joints.map((j) => [j.id, j.position]));
  const segment = (name: string, from: string, to: string, radius: number, t0 = 0, t1 = 1) => {
    const a = joints.get(from),
      b = joints.get(to);
    if (a && b) addPart(name, mix(a, b, t0), mix(a, b, t1), radius);
  };
  if (actor.whiteModelTier === "L1") {
    segment("torso", "pelvis", "neck", 0.15, 0.15, 0.85);
    segment("head", "head", "headTop", 0.122, 0.5, 0.5);
    for (const side of ["left", "right"])
      for (const [start, middle, tip, length, r] of [
        ["UpperArm", "LowerArm", "Hand", 0.6, 0.055],
        ["Thigh", "Shin", "Foot", 0.965, 0.068],
      ] as const) {
        const p = joints.get(side + start),
          q = joints.get(side + tip);
        if (!p || !q) continue;
        const a = localPoint(p, actor.world);
        const end = distance(p, q) < 1e-6 ? (joints.get(side + middle) ?? q) : q;
        const axis = distance(p, end) < 1e-6 ? ([0, -1, 0] as Vec3) : normalize(sub(localPoint(end, actor.world), a));
        addPart(side + start, world(add(a, mul(axis, r))), world(add(a, mul(axis, length - r))), r);
      }
    return parts;
  }
  const { arms, torso } = armTorsoCapsules(actor);
  for (const capsule of torso) parts.push(part(capsule.part, capsule.a, capsule.b, capsule.radius));
  segment("neck", "neck", "head", 0.064);
  segment("head", "head", "headTop", 0.102, 0.3, 0.68);
  for (const side of ["left", "right"]) {
    segment(side + "UpperArm", side + "UpperArm", side + "LowerArm", 0.058);
    for (const capsule of arms)
      if (capsule.side === side) parts.push(part(capsule.part, capsule.a, capsule.b, capsule.radius));
    segment(side + "Thigh", side + "Thigh", side + "Shin", 0.085);
    segment(side + "Shin", side + "Shin", side + "Foot", 0.058);
    // In the Alpha stage bind pose the toe pivot is on the sole. A capsule
    // centred on that pivot would report standing feet 5 cm inside the floor.
    const ankle = actor.joints.find((j) => j.id === side + "Foot");
    const toe = actor.joints.find((j) => j.id === side + "Toe");
    if (ankle && toe)
      addPart(
        side + "Foot",
        worldPoint([0, 0.0198, -0.0243], ankle.world),
        worldPoint([0, 0, 0.037], toe.world),
        0.037,
      );
  }
  if (!parts.length) {
    // Projects can supply their own skeleton with non-humanoid semantic IDs.
    for (const j of actor.joints) {
      const parent = j.parentId && joints.get(j.parentId);
      if (parent && j.parentId !== "root" && j.radius > 0) parts.push(part(j.id, parent, j.position, j.radius));
    }
  }
  return parts;
}
type Witness = { depth: number; point: Vec3; part: string; otherPart?: string };

function actorContact(a: BodyPart[], b: BodyPart[], minimum: number): Witness | undefined {
  let best: Witness | undefined;
  for (const left of a)
    for (const right of b) {
      if (!overlaps(left, right)) continue;
      const [p, q] = closestSegmentPoints(left.a, left.b, right.a, right.b);
      const depth = left.radius + right.radius - distance(p, q);
      if (depth > (best?.depth ?? minimum)) best = { depth, point: p, part: left.part, otherPart: right.part };
    }
  return best;
}

type MeshLookup = Pick<ReadonlyMap<string, StageMeshData>, "get">;

/** Frame-indexed scene time, end exclusive. Scanning all frame PTS in a bounded
 * window avoids hiding a one-frame penetration between sparsely sampled poses. */
export function scanScenePenetrations(scene: SceneDocument, options: PenetrationScanOptions, meshes?: MeshLookup) {
  const { startUs, endUs, shotId, collisionScope = "external", minDepthM = 0.04, maxResults = 100 } = options;
  const checkSelf = collisionScope !== "external";
  const checkExternal = collisionScope !== "self";
  const fps = scene.exportSettings.fps;
  ensure(
    Number.isSafeInteger(startUs) &&
      Number.isSafeInteger(endUs) &&
      startUs >= 0 &&
      endUs > startUs &&
      endUs <= sceneDurationUs(scene),
    "invalid-collision-window",
  );
  const shot = shotId === undefined ? undefined : scene.shots.find((s) => s.id === shotId);
  ensure(
    shotId === undefined || (shot && startUs >= shot.inUs && endUs <= shot.outUs),
    "invalid-collision-shot-window",
  );
  ensure(
    Number.isFinite(minDepthM) &&
      minDepthM >= 0 &&
      ["external", "self", "all"].includes(collisionScope) &&
      Number.isInteger(maxResults) &&
      maxResults > 0 &&
      maxResults <= 1000,
    "invalid-collision-scan-options",
  );
  const requested = options.actorIds && new Set(options.actorIds),
    others = options.otherIds && new Set(options.otherIds);
  for (const ids of [options.actorIds, options.otherIds])
    if (ids) ensure(ids.length > 0 && ids.length <= 128, "invalid-collision-selection");
  if (requested)
    for (const id of requested)
      ensure(
        scene.objects.some((o) => o.id === id && o.kind === "character"),
        "unknown-collision-actor",
        { id },
      );
  if (others)
    for (const id of others)
      ensure(id === "environment-ground" || scene.objects.some((o) => o.id === id), "unknown-collision-object", { id });
  // In the editor a counter or vehicle may be selected through its parent group.
  // Expand that selection to its physical descendants and report the exact piece.
  if (others) {
    const groups = scene.objects.filter((o) => o.kind === "group" && others.has(o.id));
    const children = new Map<string, string[]>();
    for (const o of scene.objects)
      if (o.parentId) {
        const siblings = children.get(o.parentId) ?? [];
        siblings.push(o.id);
        children.set(o.parentId, siblings);
      }
    const queue = groups.map((o) => o.id);
    const visited = new Set<string>();
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i]!;
      if (visited.has(id)) continue;
      visited.add(id);
      for (const child of children.get(id) ?? []) {
        others.add(child);
        queue.push(child);
      }
    }
  }
  const frameAtOrAfter = (us: number) => Math.max(0, Math.ceil(((us - 0.5) * fps) / 1e6));
  const startFrame = frameAtOrAfter(startUs),
    afterFrame = frameAtOrAfter(endUs),
    sampledFrames = afterFrame - startFrame;
  ensure(sampledFrames > 0 && sampledFrames <= 900, "collision-scan-frame-budget", { sampledFrames, limit: 900 });
  const stamp = (frame: number) => Math.round((frame * 1e6) / fps);
  const events: PenetrationEvent[] = [],
    previous = new Map<string, PenetrationEvent>();
  const unresolved = new Set<string>(),
    skippedActors = new Set<string>(),
    selfCheckedActors = new Set<string>();
  const assetLookup = new Map<string, ReturnType<typeof getPropMesh>>();
  const canCheck = (actorId: string, otherId: string) =>
    (!requested || requested.has(actorId)) && (!others || others.has(otherId));
  for (let f = startFrame; f < afterFrame; f++) {
    const timeUs = stamp(f);
    const activeShot = shot ?? whiteModelShotAt(scene, timeUs);
    const state = evaluateScene(scene, timeUs, activeShot ? { shotId: activeShot.id } : undefined);
    function report(actor: EvaluatedObject, id: string, name: string, hit: Witness, kind: PenetrationEvent["kind"]) {
      const key = JSON.stringify(kind === "actor-self"
        ? [activeShot?.id, actor.id, id, kind, hit.part, hit.otherPart]
        : [activeShot?.id, actor.id, id, kind]);
      let event = previous.get(key);
      if (!event || event.endFrame !== f - 1) {
        event = {
          characterId: actor.id,
          characterName: actor.name,
          objectId: id,
          objectName: name,
          kind,
          shotId: activeShot?.id,
          startFrame: f,
          endFrame: f,
          startUs: timeUs,
          endUs: Math.min(endUs, stamp(f + 1)),
          peakFrame: f,
          peakTimeUs: timeUs,
          peakDepthM: hit.depth,
          worldPoint: hit.point,
          part: hit.part,
          otherPart: hit.otherPart,
          severity: hit.depth >= 0.1 ? "major" : "review",
        };
        events.push(event);
        previous.set(key, event);
      } else {
        event.endFrame = f;
        event.endUs = Math.min(endUs, stamp(f + 1));
        if (hit.depth > event.peakDepthM)
          Object.assign(event, {
            peakFrame: f,
            peakTimeUs: timeUs,
            peakDepthM: hit.depth,
            worldPoint: hit.point,
            part: hit.part,
            otherPart: hit.otherPart,
            severity: hit.depth >= 0.1 ? "major" : "review",
          });
      }
    }
    if (checkSelf) {
      for (const actor of state.objects) {
        if (actor.kind !== "character" || !actor.visible || !canCheck(actor.id, actor.id)) continue;
        if (!supportsArmSelfPenetration(actor)) {
          if (!checkExternal) skippedActors.add(actor.id);
          continue;
        }
        selfCheckedActors.add(actor.id);
        for (const hit of inspectArmSelfPenetrations(actor, { minDepthM })) {
          report(actor, actor.id, actor.name, {
            depth: hit.depthM, point: hit.worldPoint, part: hit.part, otherPart: hit.otherPart,
          }, "actor-self");
        }
      }
    }
    if (!checkExternal) continue;
    const solids = state.objects.filter((o) => o.visible && o.collision && o.kind !== "group");
    const characters = solids.filter(
      (o) => o.kind === "character" && (!requested || requested.has(o.id) || !others || others.has(o.id)),
    );
    const bodies = characters.map((o) => body(o));
    // Ignore an actor's own clothing/accessories, including nested pieces below a bound group.
    const ownerOf = new Map<string, string | undefined>();
    const byId = new Map(state.objects.map((o) => [o.id, o]));
    function owner(o: EvaluatedObject): string | undefined {
      if (ownerOf.has(o.id)) return ownerOf.get(o.id);
      const parent = o.parentId ? byId.get(o.parentId) : undefined;
      const id =
        o.binding?.characterId ?? (parent ? (parent.kind === "character" ? parent.id : owner(parent)) : undefined);
      ownerOf.set(o.id, id);
      return id;
    }
    const scenery = solids
      .filter((o) => o.kind !== "character" && (!others || others.has(o.id)))
      .map((o) => ({ o, bounds: objectBounds(o), carrier: owner(o) }));
    for (let i = 0; i < characters.length; i++) {
      const actor = characters[i]!,
        parts = bodies[i]!;
      if (!parts.length) {
        skippedActors.add(actor.id);
        continue;
      }
      for (let j = i + 1; j < characters.length; j++) {
        const other = characters[j]!;
        if (canCheck(actor.id, other.id)) {
          const hit = actorContact(parts, bodies[j]!, minDepthM);
          if (hit) report(actor, other.id, other.name, hit, "actor-actor");
        } else if (canCheck(other.id, actor.id)) {
          const hit = actorContact(bodies[j]!, parts, minDepthM);
          if (hit) report(other, actor.id, actor.name, hit, "actor-actor");
        }
      }
      if (requested && !requested.has(actor.id)) continue;
      for (const { o, bounds, carrier } of scenery) {
        if (carrier === actor.id) continue;
        const possible = parts.filter((p) => overlaps(p, bounds));
        if (!possible.length) continue;
        if (o.assetId && !assetLookup.has(o.assetId))
          assetLookup.set(o.assetId, meshes?.get(o.assetId) ?? getPropMesh(o.assetId));
        const mesh = o.assetId ? assetLookup.get(o.assetId) : undefined;
        if (o.assetId && !mesh) {
          unresolved.add(o.assetId);
          continue;
        }
        let best: Witness | undefined;
        for (const p of possible) {
          const hit = mesh
            ? { depth: capsuleMeshDepth(p, o, mesh, true), point: mix(p.a, p.b, 0.5) }
            : capsuleSolidContact(p, o);
          if (hit.depth > (best?.depth ?? minDepthM)) best = { ...hit, part: p.part };
        }
        if (best) report(actor, o.id, o.name, best, "actor-set");
      }
      if (state.environment.groundVisible && canCheck(actor.id, "environment-ground")) {
        const half = state.environment.groundSize / 2;
        let best: Witness | undefined;
        for (const p of parts) {
          const point = p.a[1] <= p.b[1] ? p.a : p.b,
            depth = -0.015 - point[1] + p.radius;
          if (Math.abs(point[0]) <= half && Math.abs(point[2]) <= half && depth > (best?.depth ?? minDepthM))
            best = { point, depth, part: p.part };
        }
        if (best) report(actor, "environment-ground", "Ground", best, "actor-set");
      }
    }
  }
  events.sort(
    (a, b) => b.peakDepthM - a.peakDepthM || a.startFrame - b.startFrame || a.characterId.localeCompare(b.characterId),
  );
  return {
    sceneId: scene.sceneId,
    revision: scene.revision,
    fps,
    startUs,
    endUs,
    sampledFrames,
    minDepthM,
    collisionScope,
    ...(checkSelf ? { selfCheckedActorIds: [...selfCheckedActors] } : {}),
    totalEvents: events.length,
    truncated: events.length > maxResults,
    events: events.slice(0, maxResults),
    unresolvedMeshIds: [...unresolved],
    unsupportedActorIds: [...skippedActors],
    method: [
      checkExternal && "World-space posed anatomical capsules and tier-specific rigid proxies; box, sphere and cylinder solids or available mesh triangles and closed volumes.",
      checkSelf && "L2 arm self-check compares hand and forearm capsules with the same actor's chest, torso and pelvis.",
      "One sample per scene frame. Proxy results include world-space witness points. They do not measure the skinned surface, subframes or dynamics.",
    ].filter(Boolean).join(" "),
  };
}
