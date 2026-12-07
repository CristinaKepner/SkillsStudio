import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DxError } from "@dx/contracts";
import {
  MAX_MODELING_INPUT_TRIANGLES,
  MAX_MODELING_INPUT_VERTICES,
  armSelfPenetrationSide,
  createObject,
  evaluateScene,
  inspectAgentRig,
  inspectObjectTransforms,
  worldPoint,
  type AgentPoseOperation,
  type SceneDocument,
  type StageDocument,
} from "@dx/previs";
import type { PrevisTools, PrevisWrite } from "./previs-tools";
import { read, scope, wrap, write } from "./previs-registration";

const id = z.string().trim().min(1).max(128);
const vec = z.tuple([z.number(), z.number(), z.number()]);
const time = z.int().min(0).max(86_400_000_000);
const sceneIds = { nodeId: scope.nodeId, sceneId: scope.sceneId };
const writes = { ...scope, dryRun: z.boolean().optional() };
const domain = z.enum(["vertex", "edge", "face"]);
const selection = z.strictObject({ domain, indices: z.array(z.int().nonnegative()).min(1) });
const grs = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("translate"), offset: vec }),
  z.strictObject({ kind: z.literal("rotate"), axis: vec, angle: z.number() }),
  z.strictObject({ kind: z.literal("scale"), factors: vec }),
]);
const poseFields = { timeUs: time, ease: z.enum(["linear", "smooth", "hold"]).optional() };
const poseKey = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("pose.rotate"),
    ...poseFields,
    jointId: id,
    rotation: vec,
    space: z.enum(["LOCAL", "POSE", "WORLD"]),
  }),
  z.strictObject({
    op: z.literal("pose.ik"),
    ...poseFields,
    endJointId: id,
    target: vec,
    pole: vec,
    space: z.enum(["POSE", "WORLD"]),
    clamp: z.boolean().optional(),
    selfCollision: z.enum(["report", "reject"]).optional(),
  }),
]);
const anchorFields = { point: vec, keys: z.array(z.strictObject({ ...poseFields, point: vec })).max(256).optional() };
const ikAnchor = z.discriminatedUnion("space", [
  z.strictObject({ space: z.literal("WORLD"), ...anchorFields }),
  z.strictObject({ space: z.literal("BONE"), jointId: id, ...anchorFields }),
  z.strictObject({ space: z.literal("OBJECT"), objectId: id, ...anchorFields }),
]);
const ikConstraintEdit = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("pose.ikConstraint.set"), constraint: z.strictObject({
    id, endJointId: id, startUs: time, endUs: time,
    target: ikAnchor, pole: ikAnchor,
    weight: z.number().min(0).max(1).optional(),
    blendInUs: time.optional(), blendOutUs: time.optional(),
  }) }),
  z.strictObject({ op: z.literal("pose.ikConstraint.delete"), constraintId: id }),
]);
const vertexIndex = z.int().nonnegative();
const meshEdit = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("replaceGeometry"),
    vertices: z.array(vec).min(3).max(MAX_MODELING_INPUT_VERTICES),
    triangles: z.array(z.tuple([vertexIndex, vertexIndex, vertexIndex])).min(1).max(MAX_MODELING_INPUT_TRIANGLES),
    materialIndices: z.array(z.int().nonnegative()).max(MAX_MODELING_INPUT_TRIANGLES).optional(),
  }),
  z.strictObject({ op: z.literal("translate"), selection, offset: vec }),
  z.strictObject({ op: z.literal("rotate"), selection, axis: vec, angle: z.number(), pivot: vec.optional() }),
  z.strictObject({ op: z.literal("scale"), selection, factors: vec, pivot: vec.optional() }),
  z.strictObject({ op: z.literal("extrude"), selection, distance: z.number() }),
]);

/** Describe achieved targets from the exact returned transaction snapshot, including previews and retries. */
function poseFeedback(scene: SceneDocument, keys: AgentPoseOperation[]) {
  const byTime = new Map<number, AgentPoseOperation[]>();
  for (const key of keys) {
    const group = byTime.get(key.timeUs);
    if (group) group.push(key);
    else byTime.set(key.timeUs, [key]);
  }
  return [...byTime].map(([timeUs, group]) => {
    const jointId = (k: AgentPoseOperation) => (k.op === "pose.ik" ? k.endJointId : k.jointId);
    const selfCollisionSides = [...new Set(group.flatMap(key => {
      const side = key.op === "pose.ik" ? armSelfPenetrationSide(key.endJointId) : undefined;
      return side ? [side] : [];
    }))];
    const rig = inspectAgentRig(scene, group[0]!.objectId, timeUs, {
      jointIds: [...new Set(group.map(jointId))],
      selfCollisionSides,
    });
    return {
      timeUs,
      joints: rig.joints.map((j) => ({
        id: j.id,
        worldPosition: j.worldPosition,
        worldRotation: j.worldRotation,
      })),
      targets: group.flatMap((key) => {
        if (key.op !== "pose.ik") return [];
        const requestedWorld = key.space === "WORLD" ? key.target : worldPoint(key.target, rig.objectWorld);
        const achievedWorld = rig.joints.find((j) => j.id === key.endJointId)!.worldPosition;
        const selfCollision = rig.selfCollisions?.find(check => check.side === armSelfPenetrationSide(key.endJointId));
        return [
          {
            endJointId: key.endJointId,
            requestedWorld,
            achievedWorld,
            residualMeters: Math.hypot(...requestedWorld.map((n, i) => n - achievedWorld[i]!)),
            ...(selfCollision ? { selfCollision } : {}),
          },
        ];
      }),
    };
  });
}

export function registerStageOperatorTools(server: McpServer, tools: PrevisTools) {
  async function apply(
    args: PrevisWrite & { dryRun?: boolean },
    operations: Record<string, unknown>[],
    summarize: (scene: SceneDocument) => unknown,
  ) {
    const receipt = await tools.write("previs.apply", { ...args, operations });
    if (!receipt.ok) return receipt;
    const value = receipt.value as { document: StageDocument };
    const scene = value.document.scenes.find((s) => s.sceneId === args.sceneId)!;
    const { value: _document, ...metadata } = receipt;
    return {
      ...metadata,
      sceneId: scene.sceneId,
      revision: args.dryRun ? args.expectedSceneRevision : scene.revision,
      dryRun: args.dryRun === true,
      result: summarize(scene),
    };
  }
  server.registerTool(
    "previs_object_inspect",
    {
      title: "Object mode · Inspect transforms",
      annotations: read,
      description:
        "Sample explicit scene object IDs at a scene time. Read local and evaluated world transforms, size, parent and binding. DirectorX uses a right-handed Y-up stage, metres, XYZ Euler radians and integer microseconds.",
      inputSchema: { ...sceneIds, objectIds: z.array(id).min(1).max(100), timeUs: time.default(0) },
    },
    (args) => wrap(() => tools.inspect({ kind: "previs.object-inspect", ...args })),
  );
  server.registerTool(
    "previs_object_add",
    {
      title: "Object mode · Add a primitive or rig",
      annotations: write,
      description:
        "Add an ordinary editable box, sphere, cylinder, group or rigged character. Position is the object origin in world metres. Size gives primitive dimensions (use transform for rig scale). Defaults objectId to commandId for repeatable creation.",
      inputSchema: {
        ...writes,
        kind: z.enum(["box", "sphere", "cylinder", "group", "character"]),
        name: z.string().trim().min(1).max(128),
        objectId: id.optional(),
        position: vec.optional(),
        size: vec.optional(),
      },
    },
    ({ kind, name, objectId, position, size, ...args }) =>
      wrap(() => {
        const object = createObject(kind, name, objectId ?? args.commandId);
        if (position) object.transform.position = position;
        if (size) {
          if (kind === "group" || kind === "character")
            throw new DxError("input.invalid", { reason: "use-transform-scale-for-this-kind", kind });
          object.size = size;
        }
        return apply(args, [{ op: "object.add", object }], () => ({ objectId: object.id, name, kind }));
      }),
  );
  server.registerTool(
    "previs_object_transform",
    {
      title: "Object mode · Move, rotate or scale",
      annotations: write,
      description:
        "Relative G/R/S on exact IDs. WORLD uses stage axes; LOCAL uses each object's evaluated axes. Pivot is individual origins (default), median of selected hierarchy roots, or a world point. Selected children inherit once. Include timeUs to insert or merge transform keys; omit for base transforms. Bound objects and driven channels report conflicts.",
      inputSchema: {
        ...writes,
        objectIds: z.array(id).min(1).max(100),
        space: z.enum(["WORLD", "LOCAL"]),
        pivot: z.union([z.enum(["INDIVIDUAL", "MEDIAN"]), vec]).optional(),
        timeUs: time.optional(),
        action: grs,
      },
    },
    ({ objectIds, space, pivot, timeUs, action, ...args }) =>
      wrap(() =>
        apply(args, [{ op: "object.transform", objectIds, space, pivot, timeUs, action }], (scene) =>
          inspectObjectTransforms(scene, objectIds, timeUs ?? 0),
        ),
      ),
  );
  server.registerTool(
    "previs_character_tier",
    {
      title: "Character · Set white-model tier for one shot",
      annotations: write,
      description:
        "Choose one character's visible preset throughout the specified shot. L0 shows root travel, L1 adds one straight cylinder per arm and leg and L2 uses the skinned Mixamo Alpha mannequin. Look up shotId and objectId with previs_read. The actor keeps its identity color and animation across cuts. dryRun previews the undoable edit.",
      inputSchema: { ...writes, shotId: id, objectId: id, tier: z.enum(["L0", "L1", "L2"]) },
    },
    ({ objectId, shotId, tier, ...args }) => wrap(() =>
      apply(args, [{ op: "character.tier.set", objectId, shotId, tier }], () => ({ shotId, objectId, tier })),
    ),
  );
  server.registerTool(
    "previs_character_reshape",
    {
      title: "Character · Change body size and build",
      annotations: write,
      description:
        "Change one named character's body for the full scene. Provide its objectId and a relative statureFactor (uniform body size) or buildFactor (thickness of the torso and limbs), or both. For example 1.1 makes that dimension 10% larger. Keep the actor's movement, pose keys and clip timing. In the desktop Director this requests permission for that character in the current turn. Use previs_pose_key for a gesture or pose.",
      inputSchema: {
        ...writes, objectId: id,
        statureFactor: z.number().positive().optional(),
        buildFactor: z.number().positive().optional(),
      },
    },
    ({ objectId, statureFactor, buildFactor, ...args }) =>
      wrap(() => apply(args, [{ op: "character.reshape", objectId, statureFactor, buildFactor }], scene => {
        const actor = scene.objects.find(o => o.id === objectId)!;
        return {
          objectId, name: actor.name, scale: actor.transform.scale,
          localPelvisRadiusMeters: actor.skeleton?.joints.find(j => j.id === "pelvis")?.radius,
        };
      })),
  );
  server.registerTool(
    "previs_mesh_inspect",
    {
      title: "Edit mode · Inspect mesh elements",
      annotations: read,
      description:
        "Page integer vertex, edge or triangle-face IDs and local metric coordinates. Reinspect after changes in topology. Counts, nextOffset and editability identify the usable selection.",
      inputSchema: {
        ...sceneIds,
        objectId: id,
        element: domain.default("face"),
        offset: z.int().nonnegative().default(0),
        limit: z.int().min(1).max(256).default(32),
      },
    },
    (args) => wrap(() => tools.inspect({ kind: "previs.modeling-mesh", ...args })),
  );
  server.registerTool(
    "previs_mesh_edit",
    {
      title: "Edit mode · Transform, extrude or replace prop geometry",
      annotations: write,
      description:
        "Ordered edits on a single instance in object-local metres. Select element indices returned by previs_mesh_inspect. Transform selected vertices/edges/faces around their centroid or an explicit local pivot; extrude a face region by signed distance along its normal. To author a custom prop silhouette, use replaceGeometry with local metre vertices and zero-based outward-wound triangles; optional materialIndices select one existing material slot per triangle (default 0). The object retains its origin, transform and animation. Uses immutable project geometry and one undo point. dryRun computes the result without changing the project.",
      inputSchema: { ...writes, objectId: id, edits: z.array(meshEdit).min(1).max(64) },
    },
    ({ objectId, edits, ...args }) =>
      wrap(() =>
        apply(args, [{ op: "mesh.edit", objectId, edits }], (scene) => {
          const object = scene.objects.find((o) => o.id === objectId)!;
          const asset = scene.meshAssets?.find((a) => a.id === object.assetId);
          return { objectId, size: object.size, assetId: asset?.id, hash: asset?.hash };
        }),
      ),
  );
  server.registerTool(
    "previs_collision_check",
    {
      title: "Check character penetration over a scene time range",
      annotations: read,
      description:
        "Scan every frame in [startUs,endUs) at the scene export fps, up to 900 frames per call. Supply shotId for the shot being reviewed. " +
        "collisionScope defaults to external (visible, collision-enabled actors and other objects). Use self to check a detailed actor's hand and forearm against its own chest, torso and pelvis, or all to run both checks. " +
        "Use actorIds to select performers. otherIds filters counterparts, so omit it for a self-only check or include the same actor ID. " +
        "Self events have kind actor-self, the same actor ID as characterId and objectId, and both body parts. selfCheckedActorIds lists actors with the required arm and torso joints. " +
        "Returns world-space capsule proxy intervals, affected parts, peak frame/time and depth in metres. Default minimum depth is 0.04 m. " +
        "Check unresolved geometry and truncated results, inspect major events from the shot and another view, repair the staging and repeat.",
      inputSchema: {
        ...sceneIds,
        startUs: time,
        endUs: time,
        shotId: id.optional(),
        actorIds: z.array(id).min(1).max(128).optional(),
        otherIds: z.array(id).min(1).max(128).optional(),
        collisionScope: z.enum(["external", "self", "all"]).optional(),
        minDepthM: z.number().nonnegative().optional(),
        maxResults: z.int().min(1).max(1000).optional(),
      },
    },
    (args) => wrap(() => tools.inspect({ kind: "previs.collision-check", ...args })),
  );
  server.registerTool(
    "previs_rig_inspect",
    {
      title: "Pose mode · Inspect bones and project to camera",
      annotations: read,
      description:
        "At the scene time read bone hierarchy, rest and evaluated transforms, and which system drives each bone. Active live IK constraints include world targets, applied weights, actual endpoints and residuals. Filter jointIds for compact output. With cameraId, screen.x/y are normalized from the top-left; check depth, behind and inFrame. POSE is the armature space, LOCAL the bone rest frame.",
      inputSchema: {
        ...sceneIds,
        objectId: id,
        timeUs: time,
        jointIds: z.array(id).min(1).max(256).optional(),
        cameraId: id.optional(),
      },
    },
    (args) => wrap(() => tools.inspect({ kind: "previs.rig-inspect", ...args })),
  );
  server.registerTool(
    "previs_pose_key",
    {
      title: "Pose mode · Key FK and two-bone IK",
      annotations: write,
      description:
        "At explicit key times, set absolute FK orientation or solve a two-bone chain to a position and pole point (elbow/knee bending plane). For a hand select the hand as endJointId. LOCAL rotation is relative to the bone rest frame; POSE is armature space; WORLD is stage space. A target and pole share their specified space. Unreachable IK fails unless clamp:true. Returns achieved world positions and IK residuals in metres. " +
        "Hand IK reports that arm's forearm and palm overlap with its own torso, chest or pelvis at the key time in targets[].selfCollision. The default selfCollision:'report' keeps the requested target and pole. Use selfCollision:'reject' to refuse the batch if a supported arm overlaps a body proxy by more than 0.02 m, or if the chain cannot be checked. Findings name both parts and provide depth and a world point. " +
        "Keys are baked pose keys. Use previs_collision_check for the frames between them. Multiple keys for this actor form one undoable edit. dryRun previews without committing; use a fresh commandId to apply.",
      inputSchema: { ...writes, objectId: id, keys: z.array(poseKey).min(1).max(100) },
    },
    ({ objectId, keys, ...args }) =>
      wrap(() => {
        const operations = keys.map((k) => ({ ...k, objectId }));
        return apply(args, operations, (scene) => poseFeedback(scene, operations));
      }),
  );
  server.registerTool("previs_ik_constraints", {
    title: "Pose mode · Set live IK targets over an interval",
    annotations: write,
    description:
      "Add or replace constraints by ID, or delete them. One atomic, undoable edit for one character. Live IK solves after clip and joint-curve layers at each scene time in [startUs,endUs). " +
      "For a hand or foot use its bone ID as endJointId. Each target and elbow/knee pole is a point in stage WORLD, this actor's upstream BONE (for example torso or a clavicle), or another OBJECT's local coordinates. " +
      "Optional offset keys are strictly increasing scene microseconds inside the interval. Use blendInUs and blendOutUs for smooth engagement and release. Cyclic targets and overlapping chains are rejected. " +
      "Unreachable targets are clamped each frame. Inspect achieved endpoints and residuals with sampleTimesUs or previs_rig_inspect, and check collision with previs_collision_check. dryRun validates a snapshot without saving.",
    inputSchema: { ...writes, objectId: id, edits: z.array(ikConstraintEdit).min(1).max(32), sampleTimesUs: z.array(time).max(8).optional() },
  }, ({ objectId, edits, sampleTimesUs, ...args }) => wrap(() => apply(args, edits.map(edit => ({ ...edit, objectId })), scene => ({
    objectId,
    constraints: scene.objects.find(o => o.id === objectId)!.ikConstraints ?? [],
    samples: (sampleTimesUs ?? []).map(timeUs => ({
      timeUs,
      results: evaluateScene(scene, timeUs).objects.find(o => o.id === objectId)!.ikConstraintSamples ?? [],
    })),
  }))));
}
