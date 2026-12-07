import { localPoint } from "./math";
import type { PropMesh } from "./prop-library";
import type { EvaluatedObject, Vec3 } from "./types";

type Bounds = [number, number, number, number, number, number];
type Node = { bounds: Bounds; children?: [Node, Node]; start: number; end: number };
type MeshIndex = { root: Node; order: Uint32Array; closed?: boolean };
type Axis = 0 | 1 | 2;
const axes = [0, 1, 2] as const;
const emptyBounds = (): Bounds => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
const indices = new WeakMap<PropMesh, MeshIndex>();

/** Immutable assets share a local-space index across all instances, poses and animation frames. */
function meshIndex(mesh: PropMesh): MeshIndex {
  const cached = indices.get(mesh);
  if (cached) return cached;
  const count = mesh.indices.length / 3;
  const order = new Uint32Array(count);
  const faces = new Float64Array(count * 6);
  for (let face = 0; face < count; face++) {
    order[face] = face;
    const a = mesh.indices[face * 3]! * 3;
    const b = mesh.indices[face * 3 + 1]! * 3;
    const c = mesh.indices[face * 3 + 2]! * 3;
    for (const axis of axes) {
      const x = mesh.positions[a + axis]!, y = mesh.positions[b + axis]!, z = mesh.positions[c + axis]!;
      faces[face * 6 + axis] = Math.min(x, y, z);
      faces[face * 6 + 3 + axis] = Math.max(x, y, z);
    }
  }
  function build(start: number, end: number): Node {
    const bounds = emptyBounds();
    for (let i = start; i < end; i++) {
      const offset = order[i]! * 6;
      for (const axis of axes) {
        bounds[axis] = Math.min(bounds[axis], faces[offset + axis]!);
        bounds[axis + 3] = Math.max(bounds[axis + 3]!, faces[offset + axis + 3]!);
      }
    }
    const node: Node = { start, end, bounds };
    if (end - start <= 8) return node;
    let splitAxis: Axis = 0;
    for (const axis of axes) {
      if (bounds[axis + 3]! - bounds[axis] > bounds[splitAxis + 3]! - bounds[splitAxis]) splitAxis = axis;
    }
    const split = bounds[splitAxis] + bounds[splitAxis + 3]!;
    let mid = start;
    for (let i = start; i < end; i++) {
      const face = order[i]!, offset = face * 6 + splitAxis;
      if (faces[offset]! + faces[offset + 3]! < split) {
        order[i] = order[mid]!;
        order[mid++] = face;
      }
    }
    // Bound recursion for coincident faces and highly non-uniform geometry.
    const minimumSide = Math.ceil((end - start) / 16);
    if (mid - start < minimumSide || end - mid < minimumSide) mid = (start + end) >>> 1;
    node.children = [build(start, mid), build(mid, end)];
    return node;
  }
  const index = { root: build(0, count), order };
  indices.set(mesh, index);
  return index;
}

export function meshVertex(mesh: PropMesh, index: number, object: EvaluatedObject): Vec3 {
  const m = object.worldMatrix, p = index * 3;
  const x = mesh.positions[p]! * object.size[0];
  const y = mesh.positions[p + 1]! * object.size[1];
  const z = mesh.positions[p + 2]! * object.size[2];
  return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!,
    m[1]! * x + m[5]! * y + m[9]! * z + m[13]!,
    m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
}

/** Query in normalized asset coordinates, measure candidate faces in world metres (including shear). */
export function visitMeshTriangles(mesh: PropMesh, object: EvaluatedObject, points: readonly Vec3[], margin: number,
  visit: (a: Vec3, b: Vec3, c: Vec3) => void): void {
  const world = emptyBounds(), bounds = emptyBounds();
  for (const p of points) for (const axis of axes) {
    world[axis] = Math.min(world[axis], p[axis] - margin);
    world[axis + 3] = Math.max(world[axis + 3]!, p[axis] + margin);
  }
  for (const x of [world[0], world[3]]) for (const y of [world[1], world[4]]) for (const z of [world[2], world[5]]) {
    const local = localPoint([x, y, z], object.world);
    for (const axis of axes) {
      const value = local[axis] / object.size[axis];
      bounds[axis] = Math.min(bounds[axis], value);
      bounds[axis + 3] = Math.max(bounds[axis + 3]!, value);
    }
  }
  const { root, order } = meshIndex(mesh);
  function walk(node: Node): void {
    for (const axis of axes) {
      if (node.bounds[axis] > bounds[axis + 3]! || node.bounds[axis + 3]! < bounds[axis]) return;
    }
    if (node.children) { walk(node.children[0]); walk(node.children[1]); return; }
    for (let i = node.start; i < node.end; i++) {
      const offset = order[i]! * 3;
      visit(meshVertex(mesh, mesh.indices[offset]!, object),
        meshVertex(mesh, mesh.indices[offset + 1]!, object),
        meshVertex(mesh, mesh.indices[offset + 2]!, object));
    }
  }
  walk(root);
}

/** Material/normal seams can split a topological vertex into several render vertices. */
function isClosedOriented(mesh: PropMesh): boolean {
  const vertices = new Map<string, number>(), count = mesh.positions.length / 3;
  const welded = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const p = i * 3;
    const key = `${mesh.positions[p]},${mesh.positions[p + 1]},${mesh.positions[p + 2]}`;
    let id = vertices.get(key);
    if (id === undefined) { id = vertices.size; vertices.set(key, id); }
    welded[i] = id;
  }
  const edges = new Map<number, number>();
  function pair(a: number, b: number): boolean {
    const direction = a < b ? 1 : -1;
    const key = Math.min(a, b) * count + Math.max(a, b);
    const first = edges.get(key);
    if (first !== undefined && first !== -direction) return false;
    edges.set(key, first === undefined ? direction : 0);
    return true;
  }
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = welded[mesh.indices[i]!]!, b = welded[mesh.indices[i + 1]!]!, c = welded[mesh.indices[i + 2]!]!;
    if (a === b || b === c || c === a) continue;
    if (!pair(a, b) || !pair(b, c) || !pair(c, a)) return false;
  }
  for (const edge of edges.values()) if (edge !== 0) return false;
  return edges.size >= 6;
}

/** Oriented winding along +X. Interior cavities cancel exterior shells, and an open mesh
 * never defines a volume. Half-open projected edges count triangulation diagonals once. */
export function insideMesh(mesh: PropMesh, object: EvaluatedObject, world: Vec3): boolean {
  const local = localPoint(world, object.world);
  for (const axis of axes) local[axis] /= object.size[axis];
  const index = meshIndex(mesh), box = index.root.bounds;
  if (axes.some(axis => local[axis] <= box[axis] || local[axis] >= box[axis + 3]!)) return false;
  if (!(index.closed ??= isClosedOriented(mesh))) return false;
  const [x, y, z] = local, positions = mesh.positions;
  function topLeftEdge(a: number, b: number): boolean {
    const dy = positions[b + 1]! - positions[a + 1]!, dz = positions[b + 2]! - positions[a + 2]!;
    const area = dy * (z - positions[a + 2]!) - dz * (y - positions[a + 1]!);
    return area > 0 || (area === 0 && (dz > 0 || (dz === 0 && dy < 0)));
  }
  function winding(node: Node): number {
    const b = node.bounds;
    if (x >= b[3] || y < b[1] || y > b[4] || z < b[2] || z > b[5]) return 0;
    if (node.children) return winding(node.children[0]) + winding(node.children[1]);
    let sum = 0;
    for (let i = node.start; i < node.end; i++) {
      const offset = index.order[i]! * 3, a = mesh.indices[offset]! * 3;
      const b = mesh.indices[offset + 1]! * 3, c = mesh.indices[offset + 2]! * 3;
      const ux = positions[b]! - positions[a]!, uy = positions[b + 1]! - positions[a + 1]!, uz = positions[b + 2]! - positions[a + 2]!;
      const vx = positions[c]! - positions[a]!, vy = positions[c + 1]! - positions[a + 1]!, vz = positions[c + 2]! - positions[a + 2]!;
      const nx = uy * vz - uz * vy;
      if (nx === 0) continue;
      const second = nx > 0 ? b : c, third = nx > 0 ? c : b;
      if (!topLeftEdge(a, second) || !topLeftEdge(second, third) || !topLeftEdge(third, a)) continue;
      const ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const hit = positions[a]! - (ny * (y - positions[a + 1]!) + nz * (z - positions[a + 2]!)) / nx;
      if (hit > x) sum += Math.sign(nx);
    }
    return sum;
  }
  // In the renderer's front-face convention, a single inward-facing shell (e.g. a
  // room's interior lining) encloses air; a positive winding encloses material.
  return winding(index.root) > 0;
}
