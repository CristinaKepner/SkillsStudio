import type {
  Collision,
  Diagnostics,
  EvaluatedObject,
  EvaluatedScene,
  Region,
  SceneDocument,
  Transform,
  Vec2,
  Vec3,
  ViewPose,
} from "./types";
import {
  add,
  clamp,
  cross,
  distance,
  dot,
  length,
  maximumScale,
  mix,
  mul,
  normalize,
  quaternion,
  rotate,
  segmentDistance,
  sub,
  transformMatrix,
  worldPoint,
} from "./math";
import { evaluateScene } from "./evaluate";
import { insideMesh, meshVertex, visitMeshTriangles } from "./mesh-collision";
import type { StageMeshData } from "./mesh-assets";
import { getPropMesh, type PropMesh } from "./prop-library";
import { pointInPolygon, polygonArea, segmentsIntersect } from "./validate";

export interface Capsule {
  a: Vec3;
  b: Vec3;
  radius: number;
  part: string;
}
const CONTACT_TOLERANCE = 0.02;
const CAMERA_MARGIN = 0.035;
function capsules(o: EvaluatedObject): Capsule[] {
  const js = new Map(o.joints.map((j) => [j.id, j]));
  return o.joints
    .filter((j) => j.radius > 0 && j.parentId !== "root")
    .map((j) => ({
      a: j.parentId ? js.get(j.parentId)!.position : j.position,
      b: j.position,
      radius: j.radius,
      part: j.id,
    }));
}
function boxLocal(p: Vec3, t: Transform): Vec3 {
  const q = quaternion(t.rotation);
  return rotate(sub(p, t.position), [-q[0], -q[1], -q[2], q[3]]);
}
function halfSize(o: EvaluatedObject): Vec3 {
  return o.size.map((s, i) => s * o.world.scale[i]! * 0.5) as Vec3;
}
function signedDistanceBox(p: Vec3, half: Vec3): number {
  const d = p.map((v, i) => Math.abs(v) - half[i]!) as Vec3;
  return (
    Math.hypot(...d.map((v) => Math.max(0, v))) + Math.min(Math.max(...d), 0)
  );
}
function triangleDistance(p: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const ab = sub(b, a),
    ac = sub(c, a),
    ap = sub(p, a),
    d1 = dot(ab, ap),
    d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return length(ap);
  const bp = sub(p, b),
    d3 = dot(ab, bp),
    d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return length(bp);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0)
    return distance(p, add(a, mul(ab, d1 / (d1 - d3))));
  const cp = sub(p, c),
    d5 = dot(ab, cp),
    d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return length(cp);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0)
    return distance(p, add(a, mul(ac, d2 / (d2 - d6))));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0)
    return distance(
      p,
      add(b, mul(sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)))),
    );
  return Math.abs(dot(ap, normalize(cross(ab, ac))));
}
const BOX_FACES = [
  [0, 1, 3, 2],
  [4, 6, 7, 5],
  [0, 4, 5, 1],
  [2, 3, 7, 6],
  [0, 2, 6, 4],
  [1, 5, 7, 3],
];
function solidDistance(p: Vec3, o: EvaluatedObject): number {
  const q = boxLocal(p, o.world),
    h = halfSize(o);
  if (o.world.shear)
    return signedDistancePoly(p, primitivePoly(o), o.world.position);
  if (o.kind === "sphere") {
    // Exact on spheres; converges to the ellipse boundary for non-uniform instances.
    const k0 = Math.hypot(q[0] / h[0], q[1] / h[1], q[2] / h[2]),
      k1 = Math.hypot(q[0] / h[0] ** 2, q[1] / h[1] ** 2, q[2] / h[2] ** 2);
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(...h);
  }
  if (o.kind === "cylinder") {
    const radial =
        (Math.hypot(q[0] / h[0], q[2] / h[2]) - 1) * Math.min(h[0], h[2]),
      vertical = Math.abs(q[1]) - h[1];
    return (
      Math.hypot(Math.max(0, radial), Math.max(0, vertical)) +
      Math.min(Math.max(radial, vertical), 0)
    );
  }
  return signedDistanceBox(q, h);
}
/** Approximate maximum inward distance along this anatomical capsule, in world metres. */
export function capsuleSolidContact(c: Capsule, o: EvaluatedObject): { depth: number; point: Vec3 } {
  // The distance to a convex solid along a line is convex. Minimize on the complete bone segment.
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 32; i++) {
    const a = lo + (hi - lo) / 3,
      b = hi - (hi - lo) / 3;
    if (solidDistance(mix(c.a, c.b, a), o) < solidDistance(mix(c.a, c.b, b), o))
      hi = b;
    else lo = a;
  }
  const mid = mix(c.a, c.b, (lo + hi) / 2);
  let point = mid, nearest = solidDistance(mid, o);
  for (const end of [c.a, c.b]) {
    const d = solidDistance(end, o);
    if (d < nearest) { nearest = d; point = end; }
  }
  return { depth: c.radius - nearest, point };
}
function capsuleSolidDepth(c: Capsule, o: EvaluatedObject): number {
  return capsuleSolidContact(c, o).depth;
}

type DiagnosticMeshes = Pick<ReadonlyMap<string, StageMeshData>, "get">;

function meshFor(o: EvaluatedObject, meshes?: DiagnosticMeshes): PropMesh | undefined {
  return o.kind === "box" && o.assetId ? meshes?.get(o.assetId) ?? getPropMesh(o.assetId) : undefined;
}

function segmentTriangleDistance(p: Vec3, q: Vec3, a: Vec3, b: Vec3, c: Vec3): number {
  const ab = sub(b, a), ac = sub(c, a), n = cross(ab, ac);
  if (dot(n, n) < 1e-24) return Infinity;
  const fromPlane = dot(sub(p, a), n), toPlane = dot(sub(q, a), n);
  if (fromPlane * toPlane <= 0 && fromPlane !== toPlane) {
    const hit = mix(p, q, fromPlane / (fromPlane - toPlane));
    if (dot(cross(ab, sub(hit, a)), n) >= 0 &&
        dot(cross(sub(c, b), sub(hit, b)), n) >= 0 &&
        dot(cross(sub(a, c), sub(hit, c)), n) >= 0) return 0;
  }
  return Math.min(triangleDistance(p, a, b, c), triangleDistance(q, a, b, c),
    segmentDistance(p, q, a, b), segmentDistance(p, q, b, c), segmentDistance(p, q, c, a));
}

export function capsuleMeshDepth(capsule: Capsule, object: EvaluatedObject, mesh: PropMesh, measureInterior = false): number {
  let depth = 0;
  visitMeshTriangles(mesh, object, [capsule.a, capsule.b], capsule.radius, (a, b, c) => {
    depth = Math.max(depth, capsule.radius - segmentTriangleDistance(capsule.a, capsule.b, a, b, c));
  });
  if (!measureInterior && depth > CONTACT_TOLERANCE) return depth;
  // A small limb can lie entirely inside a closed prop, far from the nearest face.
  for (const point of [mix(capsule.a, capsule.b, 0.5), capsule.a, capsule.b]) {
    const interior = interiorMeshDepth(mesh, object, point);
    if (interior > 0) {
      depth = Math.max(depth, capsule.radius + interior);
      if (!measureInterior) return depth;
    }
  }
  return depth;
}

function interiorMeshDepth(mesh: PropMesh, object: EvaluatedObject, point: Vec3): number {
  if (!insideMesh(mesh, object, point)) return 0;
  let nearest = Infinity;
  // Once a face is within the search radius, the query has visited every nearer face.
  const limit = distance(point, object.world.position) + 2 * broadRadius(object) + CONTACT_TOLERANCE;
  for (let radius = CONTACT_TOLERANCE; radius < 2 * limit; radius *= 2) {
    visitMeshTriangles(mesh, object, [point], radius, (a, b, c) => {
      const n = cross(sub(b, a), sub(c, a));
      if (dot(n, n) > 1e-24) nearest = Math.min(nearest, triangleDistance(point, a, b, c));
    });
    if (nearest <= radius) return nearest;
  }
  return 0;
}
function broadRadius(o: EvaluatedObject): number {
  return o.kind === "character"
    ? Math.max(
        0,
        ...o.joints.map(
          (j) => distance(j.position, o.world.position) + j.radius,
        ),
      )
    : Math.hypot(...o.size.map((v) => v * 0.5)) * maximumScale(o.world);
}
function nearObjects(a: EvaluatedObject, b: EvaluatedObject): boolean {
  return (
    distance(a.world.position, b.world.position) <=
    broadRadius(a) + broadRadius(b) + 0.1
  );
}
/** Read-only diagnostics: these never move an object, reject an edit, or block recording. */
export function diagnoseEvaluated(scene: EvaluatedScene, meshes?: DiagnosticMeshes): Diagnostics {
  const solids = scene.objects.filter(
      (o) => o.visible && o.collision && o.kind !== "group",
    ),
    characters = solids.filter((o) => o.kind === "character"),
    collisions: Collision[] = [];
  for (const actor of characters) {
    const parts = capsules(actor);
    if (scene.environment.groundVisible)
      for (const part of parts) {
        const depth = part.radius - Math.min(part.a[1], part.b[1]);
        if (depth > CONTACT_TOLERANCE)
          collisions.push({
            characterId: actor.id,
            part: part.part,
            objectId: "environment-ground",
            objectName: "Ground",
            depth,
          });
      }
    for (const other of solids) {
      if (
        other.id === actor.id ||
        other.binding?.characterId === actor.id ||
        !nearObjects(actor, other)
      )
        continue;
      const mesh = meshFor(other, meshes);
      const otherParts = other.kind === "character" ? capsules(other) : undefined;
      for (const part of parts) {
        const depth =
          otherParts
            ? Math.max(
                0,
                ...otherParts.map(
                  (c) =>
                    part.radius +
                    c.radius -
                    segmentDistance(part.a, part.b, c.a, c.b),
                ),
              )
            : mesh ? capsuleMeshDepth(part, other, mesh) : capsuleSolidDepth(part, other);
        if (depth > CONTACT_TOLERANCE)
          collisions.push({
            characterId: actor.id,
            part: part.part,
            objectId: other.id,
            objectName: other.name,
            depth,
          });
      }
    }
  }
  // The grip is exempt, but the carried prop still collides with walls and other performers.
  for (const held of solids.filter((o) => o.binding)) {
    const heldMesh = meshFor(held, meshes);
    if (scene.environment.groundVisible) {
      const depth = -Math.min(...primitivePoly(held).vertices.map((v) => v[1]));
      if (depth > CONTACT_TOLERANCE)
        collisions.push({
          characterId: held.binding!.characterId,
          part: held.binding!.jointId,
          objectId: "environment-ground",
          objectName: "Ground",
          depth,
          heldObjectId: held.id,
        });
    }
    for (const other of solids) {
      if (
        other.id === held.id ||
        other.id === held.binding!.characterId ||
        !nearObjects(held, other)
      )
        continue;
      const depth =
        other.kind === "character"
          ? Math.max(
              0,
              ...capsules(other).map((c) => heldMesh ? capsuleMeshDepth(c, held, heldMesh) : capsuleSolidDepth(c, held)),
            )
          : objectContactDepth(held, other, heldMesh, meshFor(other, meshes));
      if (depth > CONTACT_TOLERANCE)
        collisions.push({
          characterId: held.binding!.characterId,
          part: held.binding!.jointId,
          objectId: other.id,
          objectName: other.name,
          depth,
          heldObjectId: held.id,
        });
    }
  }
  return {
    sceneId: scene.sceneId,
    revision: scene.revision,
    timeUs: scene.timeUs,
    collisions,
  };
}
export const diagnoseScene = (
  scene: SceneDocument,
  timeUs: number,
  meshes?: DiagnosticMeshes,
): Diagnostics => diagnoseEvaluated(evaluateScene(scene, timeUs), meshes);

interface Polyhedron {
  vertices: Vec3[];
  normals: Vec3[];
  edges: Vec3[];
  faces?: number[][];
}
const COLLISION_POLYS = new WeakMap<EvaluatedObject, Polyhedron>();
function signedDistancePoly(p: Vec3, poly: Polyhedron, center: Vec3): number {
  let inside = true,
    minimum = Infinity;
  for (const face of poly.faces ?? []) {
    const a = poly.vertices[face[0]!]!;
    for (let i = 1; i < face.length - 1; i++) {
      const b = poly.vertices[face[i]!]!,
        c = poly.vertices[face[i + 1]!]!;
      let n = cross(sub(b, a), sub(c, a));
      if (length(n) < 1e-12) continue;
      n = normalize(n);
      if (dot(n, sub(a, center)) < 0) n = mul(n, -1);
      if (dot(n, sub(p, a)) > 1e-10) inside = false;
      minimum = Math.min(minimum, triangleDistance(p, a, b, c));
    }
  }
  return inside ? -minimum : minimum;
}
function normalWorld(normal: Vec3, o: EvaluatedObject): Vec3 {
  const m = transformMatrix(o.world),
    a: Vec3 = [m[0]!, m[1]!, m[2]!],
    b: Vec3 = [m[4]!, m[5]!, m[6]!],
    c: Vec3 = [m[8]!, m[9]!, m[10]!];
  return normalize(
    add(
      add(mul(cross(b, c), normal[0]), mul(cross(c, a), normal[1])),
      mul(cross(a, b), normal[2]),
    ),
  );
}
function boxPoly(o: EvaluatedObject, margin = 0): Polyhedron {
  const h = o.size.map(
      (v) => v * 0.5 + margin / Math.min(...o.world.scale),
    ) as Vec3,
    m = transformMatrix(o.world),
    axes: Vec3[] = [
      [m[0]!, m[1]!, m[2]!],
      [m[4]!, m[5]!, m[6]!],
      [m[8]!, m[9]!, m[10]!],
    ],
    vertices: Vec3[] = [];
  const normals = [
    normalize(cross(axes[1]!, axes[2]!)),
    normalize(cross(axes[2]!, axes[0]!)),
    normalize(cross(axes[0]!, axes[1]!)),
  ];
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1])
        vertices.push(worldPoint([h[0] * x, h[1] * y, h[2] * z], o.world));
  return { vertices, normals, edges: axes.map(normalize), faces: BOX_FACES };
}
function primitivePoly(o: EvaluatedObject, margin = 0): Polyhedron {
  if (margin === 0 && COLLISION_POLYS.has(o)) return COLLISION_POLYS.get(o)!;
  if (o.kind !== "cylinder" && o.kind !== "sphere") {
    const p = boxPoly(o, margin);
    if (!margin) COLLISION_POLYS.set(o, p);
    return p;
  }
  const h = o.size.map(
      (v) => v * 0.5 + margin / Math.min(...o.world.scale),
    ) as Vec3,
    vertices: Vec3[] = [],
    normals: Vec3[] = [],
    edges: Vec3[] = [],
    faces: number[][] = [];
  const direction = (v: Vec3) =>
    normalize(sub(worldPoint(v, o.world), o.world.position));
  // Circumscribed rings guarantee that a verified view cannot enter the actual primitive.
  const n = 24,
    k = 1 / Math.cos(Math.PI / n);
  if (o.kind === "cylinder") {
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n,
        b = (2 * Math.PI * (i + 1)) / n;
      for (const y of [-h[1], h[1]])
        vertices.push(
          worldPoint(
            [Math.cos(a) * h[0] * k, y, Math.sin(a) * h[2] * k],
            o.world,
          ),
        );
      normals.push(
        normalWorld(
          [
            Math.cos(a + Math.PI / n) / h[0],
            0,
            Math.sin(a + Math.PI / n) / h[2],
          ],
          o,
        ),
      );
      edges.push(
        direction([
          h[0] * (Math.cos(b) - Math.cos(a)),
          0,
          h[2] * (Math.sin(b) - Math.sin(a)),
        ]),
      );
      faces.push([i * 2, i * 2 + 1, ((i + 1) % n) * 2 + 1, ((i + 1) % n) * 2]);
    }
    normals.push(normalWorld([0, 1, 0], o));
    edges.push(direction([0, 1, 0]));
    faces.push(
      Array.from({ length: n }, (_, i) => i * 2),
      Array.from({ length: n }, (_, i) => i * 2 + 1),
    );
  } else {
    // A conservative 24-ring approximation of an ellipsoid, with latitude caps.
    for (let j = 0; j <= 12; j++)
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * i) / n,
          b = (Math.PI * j) / 12;
        const v: Vec3 = [
          Math.cos(a) * Math.sin(b),
          Math.cos(b),
          Math.sin(a) * Math.sin(b),
        ];
        vertices.push(
          worldPoint(
            [v[0] * h[0] * k * k, v[1] * h[1] * k * k, v[2] * h[2] * k * k],
            o.world,
          ),
        );
        normals.push(normalWorld([v[0] / h[0], v[1] / h[1], v[2] / h[2]], o));
        if (j < 12)
          faces.push([
            j * n + i,
            j * n + ((i + 1) % n),
            (j + 1) * n + ((i + 1) % n),
            (j + 1) * n + i,
          ]);
      }
    edges.push(...normals);
  }
  const result = { vertices, normals, edges, faces };
  if (!margin) COLLISION_POLYS.set(o, result);
  return result;
}
function separation(a: Polyhedron, b: Polyhedron): number {
  const axes = [...a.normals, ...b.normals];
  for (const x of a.edges)
    for (const y of b.edges) {
      const n = cross(x, y);
      if (length(n) > 1e-8) axes.push(normalize(n));
    }
  let minimum = Infinity;
  for (const axis of axes) {
    if (length(axis) < 1e-8) continue;
    const n = normalize(axis),
      aa = a.vertices.map((v) => dot(v, n)),
      bb = b.vertices.map((v) => dot(v, n));
    // Minimum translation to separate the intervals, including complete containment.
    // Intersection width alone would miss a thin wall passing through a much wider held prop.
    const overlap = Math.min(
      Math.max(...aa) - Math.min(...bb),
      Math.max(...bb) - Math.min(...aa),
    );
    if (overlap < 0) return overlap;
    minimum = Math.min(minimum, overlap);
  }
  return minimum;
}
function trianglePoly(a: Vec3, b: Vec3, c: Vec3): Polyhedron | undefined {
  const ab = sub(b, a), bc = sub(c, b), ca = sub(a, c), normal = cross(ab, bc);
  if (dot(normal, normal) < 1e-24) return undefined;
  return { vertices: [a, b, c], normals: [normalize(normal)], edges: [ab, bc, ca].map(normalize) };
}

function objectContactDepth(held: EvaluatedObject, other: EvaluatedObject, heldMesh?: PropMesh, otherMesh?: PropMesh): number {
  if (!otherMesh) {
    if (heldMesh) return objectContactDepth(other, held, undefined, heldMesh);
    return separation(primitivePoly(held), primitivePoly(other));
  }
  const body = primitivePoly(held);
  let depth = 0;
  visitMeshTriangles(otherMesh, other, body.vertices, 0, (a, b, c) => {
    const face = trianglePoly(a, b, c);
    if (!face) return;
    const overlap = separation(body, face);
    if (overlap <= Math.max(CONTACT_TOLERANCE, depth)) return;
    if (heldMesh) {
      // An imported prop's bounding polyhedron only selects candidates. Its own
      // holes and a hollow room may both be empty at the apparent intersection.
      let touches = false;
      visitMeshTriangles(heldMesh, held, face.vertices, 0, (p, q, r) => {
        if (touches) return;
        const epsilon = 1e-8;
        touches = segmentTriangleDistance(p, q, a, b, c) <= epsilon ||
          segmentTriangleDistance(q, r, a, b, c) <= epsilon ||
          segmentTriangleDistance(r, p, a, b, c) <= epsilon ||
          segmentTriangleDistance(a, b, p, q, r) <= epsilon ||
          segmentTriangleDistance(b, c, p, q, r) <= epsilon ||
          segmentTriangleDistance(c, a, p, q, r) <= epsilon;
      });
      if (!touches) return;
    }
    depth = overlap;
  });
  if (depth > CONTACT_TOLERANCE) return depth;
  const sample = heldMesh ? meshVertex(heldMesh, heldMesh.indices[0]!, held) : held.world.position;
  depth = Math.max(depth, interiorMeshDepth(otherMesh, other, sample));
  if (heldMesh && depth <= CONTACT_TOLERANCE)
    depth = Math.max(depth, interiorMeshDepth(heldMesh, held, meshVertex(otherMesh, otherMesh.indices[0]!, other)));
  return depth;
}
function cameraPoly(p: ViewPose): Polyhedron {
  let f = normalize(sub(p.target, p.position));
  if (length(f) < 0.5) f = [0, 0, -1];
  let r = normalize(cross(f, [0, 1, 0]));
  if (length(r) < 0.5) r = [1, 0, 0];
  const u = normalize(cross(r, f));
  const d = p.near + CAMERA_MARGIN,
    baseHeight = Math.tan((p.fov * Math.PI) / 360) * d,
    h = baseHeight + CAMERA_MARGIN,
    w = baseHeight * p.aspect + CAMERA_MARGIN;
  const vertices: Vec3[] = [];
  for (const z of [-CAMERA_MARGIN, d])
    for (const x of [-1, 1])
      for (const y of [-1, 1]) {
        const size = z < 0 ? CAMERA_MARGIN : 1;
        vertices.push(
          add(
            add(add(p.position, mul(f, z)), mul(r, z < 0 ? size * x : w * x)),
            mul(u, z < 0 ? size * y : h * y),
          ),
        );
      }
  const v = vertices;
  const faces = [
      [0, 1, 3],
      [4, 6, 7],
      [0, 4, 5],
      [2, 3, 7],
      [0, 2, 6],
      [1, 5, 7],
    ],
    normals = faces.map(([a, b, c]) =>
      normalize(cross(sub(v[b!]!, v[a!]!), sub(v[c!]!, v[a!]!))),
    );
  const pairs = [
    [0, 1],
    [0, 2],
    [1, 3],
    [2, 3],
    [4, 5],
    [4, 6],
    [5, 7],
    [6, 7],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  return {
    vertices,
    normals,
    edges: pairs.map(([a, b]) => normalize(sub(v[b!]!, v[a!]!))),
  };
}
function convexHull(points: Vec2[]): Vec2[] {
  const ps = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]),
    cross2 = (a: Vec2, b: Vec2, c: Vec2) =>
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const lower: Vec2[] = [],
    upper: Vec2[] = [];
  for (const p of ps) {
    while (lower.length > 1 && cross2(lower.at(-2)!, lower.at(-1)!, p) <= 0)
      lower.pop();
    lower.push(p);
  }
  for (const p of ps.toReversed()) {
    while (upper.length > 1 && cross2(upper.at(-2)!, upper.at(-1)!, p) <= 0)
      upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
function polyInsideRegion(poly: Polyhedron, r: Region): boolean {
  if (
    poly.vertices.some(
      (v) =>
        v[1] < r.minY ||
        v[1] > r.maxY ||
        !pointInPolygon([v[0], v[2]], r.vertices),
    )
  )
    return false;
  const hull = convexHull(poly.vertices.map((v) => [v[0], v[2]]));
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i]!,
      b = hull[(i + 1) % hull.length]!;
    for (let j = 0; j < r.vertices.length; j++)
      if (
        segmentsIntersect(
          a,
          b,
          r.vertices[j]!,
          r.vertices[(j + 1) % r.vertices.length]!,
        )
      )
        return false;
  }
  return true;
}
/** Includes the complete near frustum and camera body, not just the camera centre. */
export function isSafeView(
  scene: EvaluatedScene,
  region: Region,
  pose: ViewPose,
): boolean {
  if (
    ![...pose.position, ...pose.target, pose.fov, pose.aspect, pose.near].every(
      Number.isFinite,
    ) ||
    pose.aspect <= 0 ||
    pose.near <= 0 ||
    pose.fov <= 0 ||
    pose.fov >= 160
  )
    return false;
  const camera = cameraPoly(pose);
  if (!polyInsideRegion(camera, region)) return false;
  const viewRadius = Math.max(
    ...camera.vertices.map((v) => distance(v, pose.position)),
  );
  for (const o of scene.objects) {
    if (!o.visible || !o.collision || o.kind === "group") continue;
    if (
      distance(pose.position, o.world.position) >
      broadRadius(o) + viewRadius + 0.1
    )
      continue;
    if (o.kind === "character") {
      // Bone capsules bounded by oriented prisms. A conservative margin prevents clipping into a limb.
      for (const c of capsules(o)) {
        const axes: Vec3[] = [
            [1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
          ],
          vertices: Vec3[] = [];
        for (const p of [c.a, c.b])
          for (const x of [-1, 1])
            for (const y of [-1, 1])
              for (const z of [-1, 1])
                vertices.push(
                  add(p, [x * c.radius, y * c.radius, z * c.radius]),
                );
        if (separation(camera, { vertices, normals: axes, edges: axes }) >= 0)
          return false;
      }
    } else if (separation(camera, primitivePoly(o)) >= 0) return false;
  }
  if (scene.environment.groundVisible && camera.vertices.some((v) => v[1] < 0))
    return false;
  return true;
}
function sightBlocked(
  scene: EvaluatedScene,
  position: Vec3,
  target: Vec3,
): boolean {
  for (const o of scene.objects) {
    if (
      !o.visible ||
      !o.collision ||
      o.kind === "character" ||
      o.kind === "group"
    )
      continue;
    const capsule = {
      a: position,
      b: mix(position, target, 0.95),
      radius: 0.005,
      part: "view",
    };
    if (capsuleSolidDepth(capsule, o) > 0) return true;
  }
  return false;
}
/** Returns null without changing the supplied view when no candidate has a safe near frustum. */
export function findSafeView(
  scene: SceneDocument,
  timeUs: number,
  region: Region,
  prior: ViewPose,
  target?: Vec3,
): ViewPose | null {
  return findSafeEvaluated(evaluateScene(scene, timeUs), region, prior, target);
}
function findSafeEvaluated(
  evaluated: EvaluatedScene,
  region: Region,
  prior: ViewPose,
  target?: Vec3,
): ViewPose | null {
  const xs = region.vertices.map((v) => v[0]),
    zs = region.vertices.map((v) => v[1]),
    minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minZ = Math.min(...zs),
    maxZ = Math.max(...zs),
    height = clamp(prior.position[1], region.minY + 0.12, region.maxY - 0.12);
  const focus =
    target ??
    ([
      xs.reduce((a, b) => a + b, 0) / xs.length,
      clamp(1.2, region.minY + 0.1, region.maxY - 0.1),
      zs.reduce((a, b) => a + b, 0) / zs.length,
    ] as Vec3);
  const candidates: Vec3[] = [prior.position];
  for (const y of [
    height,
    (region.minY + region.maxY) / 2,
    region.minY + (region.maxY - region.minY) * 0.25,
    region.minY + (region.maxY - region.minY) * 0.75,
  ]) {
    for (let x = 1; x < 12; x++)
      for (let z = 1; z < 12; z++)
        candidates.push([
          minX + ((maxX - minX) * x) / 12,
          y,
          minZ + ((maxZ - minZ) * z) / 12,
        ]);
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      candidates.push([focus[0] + Math.cos(a), y, focus[2] + Math.sin(a)]);
    }
  }
  // Edge-relative samples cover narrow and concave arms that a bounding-box lattice can miss.
  const winding = Math.sign(polygonArea(region.vertices));
  for (let i = 0; i < region.vertices.length; i++) {
    const a = region.vertices[i]!,
      b = region.vertices[(i + 1) % region.vertices.length]!,
      dx = b[0] - a[0],
      dz = b[1] - a[1],
      len = Math.hypot(dx, dz),
      nx = (-dz / len) * winding,
      nz = (dx / len) * winding;
    for (const t of [0.1, 0.25, 0.5, 0.75, 0.9])
      for (const inset of [0.08, 0.15, 0.25, 0.5, 1])
        candidates.push([
          a[0] + dx * t + nx * inset,
          height,
          a[1] + dz * t + nz * inset,
        ]);
  }
  for (const anchor of [prior.position, focus])
    for (const radius of [0.08, 0.15, 0.25, 0.5, 1, 2])
      for (let k = 0; k < 16; k++)
        candidates.push([
          anchor[0] + Math.cos((k * Math.PI) / 8) * radius,
          height,
          anchor[2] + Math.sin((k * Math.PI) / 8) * radius,
        ]);
  let best: ViewPose | null = null,
    bestScore = Infinity;
  for (const position of candidates) {
    const pose = {
      ...prior,
      position: [...position] as Vec3,
      target: [...focus] as Vec3,
    };
    if (
      distance(position, focus) < 0.08 ||
      !isSafeView(evaluated, region, pose)
    )
      continue;
    const score =
      distance(position, prior.position) +
      (sightBlocked(evaluated, position, focus) ? 1000 : 0);
    if (score < bestScore) {
      best = pose;
      bestScore = score;
    }
  }
  return best;
}
/** Swept movement: never jumps through a wall or the missing corner of a concave region. */
export function constrainViewMove(
  scene: EvaluatedScene,
  region: Region,
  from: ViewPose,
  to: ViewPose,
): ViewPose {
  if (!isSafeView(scene, region, from))
    return findSafeEvaluated(scene, region, to, to.target) ?? from;
  const motion =
    distance(from.position, to.position) +
    distance(sub(from.target, from.position), sub(to.target, to.position));
  const steps = Math.max(1, Math.ceil(motion / 0.02));
  let safe = from;
  const at = (t: number): ViewPose => ({
    position: mix(from.position, to.position, t),
    target: mix(from.target, to.target, t),
    fov: from.fov + (to.fov - from.fov) * t,
    near: from.near + (to.near - from.near) * t,
    aspect: from.aspect + (to.aspect - from.aspect) * t,
  });
  for (let i = 1; i <= steps; i++) {
    const p = at(i / steps);
    if (!isSafeView(scene, region, p)) {
      let a = (i - 1) / steps,
        b = i / steps;
      for (let k = 0; k < 12; k++) {
        const m = (a + b) / 2;
        if (isSafeView(scene, region, at(m))) a = m;
        else b = m;
      }
      return at(a);
    }
    safe = p;
  }
  return safe;
}
