import { add, cross, length, mul, normalize, rotate, sub, type Quat } from "./math";
import { validateStageMesh, type StageMeshData } from "./mesh-assets";
import type { Vec3 } from "./types";
import { ensure } from "./validate";
export { modelingMeshSource } from "./modeling-primitives";

export type ModelingDomain = "vertex" | "edge" | "face";
export interface ModelingSelection {
  domain: ModelingDomain;
  indices: number[];
}
export const MAX_MODELING_INPUT_VERTICES = 16_384;
export const MAX_MODELING_INPUT_TRIANGLES = 32_768;
interface GeometryReplacement {
  op: "replaceGeometry";
  vertices: Vec3[];
  triangles: [number, number, number][];
  /** Existing material slot per triangle. When omitted all triangles use the first slot. */
  materialIndices?: number[];
}
export type ModelingMeshEdit =
  | GeometryReplacement
  | { op: "translate"; selection: ModelingSelection; offset: Vec3 }
  | { op: "rotate"; selection: ModelingSelection; axis: Vec3; angle: number; pivot?: Vec3 }
  | { op: "scale"; selection: ModelingSelection; factors: Vec3; pivot?: Vec3 }
  | { op: "extrude"; selection: ModelingSelection; distance: number };

type Triangle = [number, number, number];
type Edge = [number, number];
interface Geometry {
  points: Vec3[];
  faces: Triangle[];
  materials: number[];
}
const domainNames = ["vertex", "edge", "face"];
const maxVertices = 300_000,
  maxFaces = 600_000;
const multiply = (a: Vec3, b: Vec3): Vec3 => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
const divide = (a: Vec3, b: Vec3): Vec3 => [a[0] / b[0], a[1] / b[1], a[2] / b[2]];
const edgeKey = (a: number, b: number) => Math.min(a, b) * maxVertices + Math.max(a, b);
function checkVec(value: unknown): asserts value is Vec3 {
  ensure(
    Array.isArray(value) && value.length === 3 && value.every(Number.isFinite),
    "invalid-modeling-vector",
  );
}
function checkFields(value: unknown, fields: string[]) {
  ensure(
    value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).every((k) => fields.includes(k)),
    "invalid-modeling-fields",
  );
}
function decode(mesh: StageMeshData, size: Vec3): Geometry {
  validateStageMesh(mesh);
  checkVec(size);
  ensure(
    size.every((v) => v > 0.0001),
    "invalid-modeling-size",
  );
  const points: Vec3[] = [],
    faces: Triangle[] = [],
    materials: number[] = [];
  for (let i = 0; i < mesh.positions.length; i += 3)
    points.push(multiply([mesh.positions[i]!, mesh.positions[i + 1]!, mesh.positions[i + 2]!], size));
  for (const group of mesh.groups)
    for (let i = group.start; i < group.start + group.count; i += 3) {
      faces.push([mesh.indices[i]!, mesh.indices[i + 1]!, mesh.indices[i + 2]!]);
      materials.push(group.materialIndex);
    }
  return { points, faces, materials };
}
const faceVector = (points: Vec3[], [a, b, c]: Triangle): Vec3 =>
  cross(sub(points[b]!, points[a]!), sub(points[c]!, points[a]!));
function edgesOf(faces: Triangle[]): Edge[] {
  const seen = new Set<number>(),
    result: Edge[] = [];
  for (const face of faces)
    for (let i = 0; i < 3; i++) {
      const a = face[i]!,
        b = face[(i + 1) % 3]!,
        key = edgeKey(a, b);
      if (!seen.has(key)) {
        seen.add(key);
        result.push([Math.min(a, b), Math.max(a, b)]);
      }
    }
  return result;
}

export function inspectModelingMesh(
  mesh: StageMeshData,
  size: Vec3,
  domain: ModelingDomain = "face",
  offset = 0,
  limit = 32,
) {
  ensure(domainNames.includes(domain), "invalid-modeling-domain");
  ensure(
    Number.isSafeInteger(offset) && offset >= 0 && Number.isSafeInteger(limit) && limit > 0 && limit <= 256,
    "invalid-modeling-page",
  );
  const { points, faces, materials } = decode(mesh, size);
  const edges = edgesOf(faces);
  const counts = { vertex: points.length, edge: edges.length, face: faces.length };
  const end = Math.min(counts[domain], offset + limit);
  const elements = [];
  for (let index = offset; index < end; index++) {
    if (domain === "vertex") elements.push({ index, position: points[index]! });
    else if (domain === "edge") elements.push({ index, vertices: edges[index]! });
    else {
      const face = faces[index]!;
      elements.push({
        index,
        vertices: face,
        materialIndex: materials[index]!,
        normal: normalize(faceVector(points, face)),
        center: mul(add(add(points[face[0]]!, points[face[1]]!), points[face[2]]!), 1 / 3),
      });
    }
  }
  return { domain, counts, elements, nextOffset: end < counts[domain] ? end : null };
}

function selectedVertices(geo: Geometry, selection: ModelingSelection): Set<number> {
  checkFields(selection, ["domain", "indices"]);
  ensure(
    domainNames.includes(selection.domain) &&
      Array.isArray(selection.indices) &&
      selection.indices.length > 0 &&
      selection.indices.length <= maxFaces * 3,
    "invalid-modeling-selection",
  );
  const elements = selection.domain === "edge" ? edgesOf(geo.faces) : geo.faces;
  const count = selection.domain === "vertex" ? geo.points.length : elements.length;
  const ids = new Set<number>(),
    seen = new Set<number>();
  for (const index of selection.indices) {
    ensure(
      Number.isInteger(index) && index >= 0 && index < count && !seen.has(index),
      "invalid-modeling-index",
      { index },
    );
    seen.add(index);
    if (selection.domain === "vertex") ids.add(index);
    else for (const id of elements[index]!) ids.add(id);
  }
  return ids;
}

interface EdgeUse {
  face: number;
  a: number;
  b: number;
}
function extrude(geo: Geometry, faceIds: number[], distance: number, affected: Set<number>) {
  ensure(Number.isFinite(distance) && distance !== 0, "invalid-modeling-distance");
  const selected = new Set(faceIds);
  // Only index edges touched by the selection. Non-selected neighbours decide whether an island needs a bottom cap.
  const incident = new Map<number, EdgeUse[]>();
  for (const id of selected) {
    const tri = geo.faces[id]!;
    for (let i = 0; i < 3; i++) incident.set(edgeKey(tri[i]!, tri[(i + 1) % 3]!), []);
  }
  const retainedVertices = new Set<number>();
  for (const [face, tri] of geo.faces.entries()) {
    for (let i = 0; i < 3; i++) {
      const a = tri[i]!,
        b = tri[(i + 1) % 3]!;
      if (!selected.has(face)) retainedVertices.add(a);
      incident.get(edgeKey(a, b))?.push({ face, a, b });
    }
  }
  const pending = new Set(selected);
  for (const start of selected) {
    if (!pending.delete(start)) continue;
    const region: number[] = [start],
      rim: EdgeUse[] = [];
    let normal: Vec3 = [0, 0, 0],
      needsBase = true;
    for (let j = 0; j < region.length; j++) {
      const id = region[j]!,
        tri = geo.faces[id]!,
        area = faceVector(geo.points, tri);
      ensure(length(area) > 0, "degenerate-modeling-face", { index: id });
      normal = add(normal, area);
      for (let i = 0; i < 3; i++) {
        const a = tri[i]!,
          b = tri[(i + 1) % 3]!,
          users = incident.get(edgeKey(a, b))!;
        ensure(users.length <= 2, "non-manifold-modeling-region");
        const other = users.find((user) => user.face !== id);
        if (other) ensure(other.a === b && other.b === a, "inconsistent-modeling-winding");
        if (!other || !selected.has(other.face)) {
          rim.push({ face: id, a, b });
          if (other) needsBase = false;
        } else if (pending.delete(other.face)) region.push(other.face);
      }
    }
    ensure(rim.length > 0 && length(normal) > 0, "closed-modeling-region");
    // A pinched boundary cannot seal into a two-manifold side wall.
    const border = new Set(rim.map((edge) => edge.a));
    ensure(
      border.size === rim.length && new Set(rim.map((edge) => edge.b)).size === rim.length,
      "non-manifold-modeling-boundary",
    );
    const offset = mul(normalize(normal), distance);
    const regionVertices = new Set(region.flatMap((id) => geo.faces[id]!));
    const upper = new Map<number, number>();
    ensure(
      geo.faces.length + rim.length * 2 + (needsBase ? region.length : 0) <= maxFaces,
      "modeling-mesh-too-large",
    );
    for (const id of regionVertices) {
      const position = add(geo.points[id]!, offset);
      let target = id;
      if (needsBase || border.has(id) || retainedVertices.has(id)) {
        target = geo.points.length;
        ensure(target < maxVertices, "modeling-mesh-too-large");
        geo.points.push(position);
      } else geo.points[id] = position;
      upper.set(id, target);
      affected.add(id);
      affected.add(target);
    }
    const reverseShell = needsBase && distance < 0;
    for (const id of region) {
      const [a, b, c] = geo.faces[id]!;
      const cap: Triangle = [upper.get(a)!, upper.get(b)!, upper.get(c)!];
      geo.faces[id] = reverseShell ? [cap[0], cap[2], cap[1]] : cap;
      if (needsBase) {
        geo.faces.push(reverseShell ? [a, b, c] : [a, c, b]);
        geo.materials.push(geo.materials[id]!);
      }
    }
    for (const { a, b, face } of rim) {
      const u = upper.get(a)!,
        v = upper.get(b)!;
      ensure(length(faceVector(geo.points, [a, b, v])) > 0, "degenerate-modeling-wall");
      if (reverseShell) geo.faces.push([a, v, b], [a, u, v]);
      else geo.faces.push([a, b, v], [a, v, u]);
      geo.materials.push(geo.materials[face]!, geo.materials[face]!);
    }
  }
}

function transformVertices(
  geo: Geometry,
  ids: Set<number>,
  edit: Exclude<ModelingMeshEdit, { op: "extrude" } | GeometryReplacement>,
) {
  const fields =
    edit.op === "translate"
      ? ["offset"]
      : edit.op === "rotate"
        ? ["axis", "angle", "pivot"]
        : ["factors", "pivot"];
  checkFields(edit, ["op", "selection", ...fields]);
  if (edit.op === "translate") {
    checkVec(edit.offset);
    for (const id of ids) geo.points[id] = add(geo.points[id]!, edit.offset);
    return;
  }
  const pivot =
    edit.pivot ??
    mul(
      [...ids].reduce((sum, id) => add(sum, geo.points[id]!), [0, 0, 0] as Vec3),
      1 / ids.size,
    );
  checkVec(pivot);
  if (edit.op === "scale") {
    checkVec(edit.factors);
    ensure(
      edit.factors.every((v) => v !== 0),
      "invalid-modeling-scale",
    );
    for (const id of ids) geo.points[id] = add(pivot, multiply(sub(geo.points[id]!, pivot), edit.factors));
    return;
  }
  checkVec(edit.axis);
  ensure(length(edit.axis) > 0 && Number.isFinite(edit.angle), "invalid-modeling-rotation");
  const axis = mul(normalize(edit.axis), Math.sin(edit.angle / 2));
  const rotation: Quat = [...axis, Math.cos(edit.angle / 2)];
  for (const id of ids) geo.points[id] = add(pivot, rotate(sub(geo.points[id]!, pivot), rotation));
}

function replacementGeometry(edit: GeometryReplacement, materialCount: number): Geometry {
  checkFields(edit, ["op", "vertices", "triangles", "materialIndices"]);
  ensure(Array.isArray(edit.vertices) && edit.vertices.length >= 3 && edit.vertices.length <= MAX_MODELING_INPUT_VERTICES,
    "invalid-modeling-vertex-count");
  ensure(Array.isArray(edit.triangles) && edit.triangles.length > 0 && edit.triangles.length <= MAX_MODELING_INPUT_TRIANGLES,
    "invalid-modeling-triangle-count");
  if (edit.materialIndices !== undefined)
    ensure(Array.isArray(edit.materialIndices) && edit.materialIndices.length === edit.triangles.length,
      "invalid-modeling-material-count");
  const points = edit.vertices.map((vertex, index): Vec3 => {
    checkVec(vertex);
    ensure(vertex.every(v => Math.abs(v) <= 50_000), "invalid-modeling-extent", { index });
    return [...vertex];
  });
  const materials: number[] = [];
  const faces = edit.triangles.map((triangle, index): Triangle => {
    ensure(Array.isArray(triangle) && triangle.length === 3
      && triangle.every(i => Number.isInteger(i) && i >= 0 && i < points.length), "invalid-modeling-index", { index });
    ensure(length(faceVector(points, triangle)) > 0, "degenerate-modeling-face", { index });
    const slot = edit.materialIndices === undefined ? 0 : edit.materialIndices[index];
    ensure(Number.isSafeInteger(slot) && slot! >= 0 && slot! < materialCount, "invalid-modeling-material-index", { index });
    materials.push(slot!);
    return [...triangle];
  });
  return { points, faces, materials };
}

function encode(geo: Geometry, source: StageMeshData, originalSize: Vec3, affected: Set<number>, replaced: boolean) {
  // Keep the existing origin for all keyframes, children and bindings. Fit a symmetric box around it.
  const size: Vec3 = [0.0002, 0.0002, 0.0002];
  for (const p of geo.points)
    for (const axis of [0, 1, 2] as const) {
      ensure(Number.isFinite(p[axis]) && Math.abs(p[axis]) <= 50_000, "invalid-modeling-extent");
      size[axis] = Math.max(size[axis], 2 * Math.abs(p[axis]));
    }
  const points = geo.points.map((p) => divide(p, size));
  const groups: StageMeshData["groups"] = [];
  for (const [face, materialIndex] of geo.materials.entries()) {
    const last = groups.at(-1);
    if (last?.materialIndex === materialIndex) last.count += 3;
    else groups.push({ start: face * 3, count: 3, materialIndex });
  }
  const mesh: StageMeshData = {
    format: "moss.stage-mesh/1",
    positions: points.flat(),
    indices: geo.faces.flat(),
    materials: structuredClone(source.materials),
    groups,
  };
  if (source.normals) {
    // Only one ring around edited vertices needs new shading normals. Keep authored normals elsewhere.
    const recalculate = new Set<number>();
    for (const face of geo.faces)
      if (face.some((id) => affected.has(id))) for (const id of face) recalculate.add(id);
    const sums = new Map<number, Vec3>();
    for (const [index, face] of geo.faces.entries()) {
      if (source.materials[geo.materials[index]!]!.flatShading || !face.some((id) => recalculate.has(id)))
        continue;
      const normal = faceVector(points, face);
      for (const id of face) if (recalculate.has(id)) sums.set(id, add(sums.get(id) ?? [0, 0, 0], normal));
    }
    mesh.normals = points.flatMap((_, id) => {
      const old = replaced ? undefined : source.normals!.slice(id * 3, id * 3 + 3) as Vec3;
      const sum = sums.get(id);
      if (sum && length(sum) > 0) return normalize(sum);
      if (old?.length === 3) return normalize(multiply(divide(old, originalSize), size));
      return [0, 0, 0];
    });
  }
  validateStageMesh(mesh);
  return { mesh, size };
}

/** Independent of the project store. All edits complete on a detached geometry before re-encoding. */
export function editModelingMesh(mesh: StageMeshData, size: Vec3, commands: readonly ModelingMeshEdit[]) {
  ensure(
    Array.isArray(commands) && commands.length > 0 && commands.length <= 64,
    "invalid-modeling-commands",
  );
  let geo = decode(mesh, size), replaced = false;
  const affected = new Set<number>();
  ensure(!mesh.terrainPaint, "unsupported-terrain-mesh");
  for (const command of commands) {
    ensure(
      command && ["translate", "scale", "rotate", "extrude", "replaceGeometry"].includes(command.op),
      "invalid-modeling-operation",
    );
    if (command.op === "replaceGeometry") {
      geo = replacementGeometry(command, mesh.materials.length);
      replaced = true;
      affected.clear();
      for (let i = 0; i < geo.points.length; i++) affected.add(i);
      continue;
    }
    const ids = selectedVertices(geo, command.selection);
    if (command.op === "extrude") {
      checkFields(command, ["op", "selection", "distance"]);
      ensure(command.selection.domain === "face", "modeling-extrude-requires-faces");
      extrude(geo, command.selection.indices, command.distance, affected);
    } else {
      if (command.op !== "translate" || ids.size !== geo.points.length) {
        for (const id of ids) affected.add(id);
      }
      transformVertices(geo, ids, command);
    }
  }
  return encode(geo, mesh, size, affected, replaced);
}
