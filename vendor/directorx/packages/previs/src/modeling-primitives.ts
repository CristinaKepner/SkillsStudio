import { validateStageMesh, type StageMeshData } from "./mesh-assets";
import { getPropMesh } from "./prop-library";
import type { StageObject } from "./types";
import { ensure } from "./validate";

function primitive(kind: "box" | "cylinder" | "sphere"): StageMeshData {
  const positions: number[] = [],
    indices: number[] = [];
  let normals: number[] | undefined;
  let capStart = 0;
  if (kind === "box") {
    positions.push(
      -0.5,
      -0.5,
      -0.5,
      0.5,
      -0.5,
      -0.5,
      0.5,
      0.5,
      -0.5,
      -0.5,
      0.5,
      -0.5,
      -0.5,
      -0.5,
      0.5,
      0.5,
      -0.5,
      0.5,
      0.5,
      0.5,
      0.5,
      -0.5,
      0.5,
      0.5,
    );
    for (const [a, b, c, d] of [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 4, 7, 3],
      [1, 2, 6, 5],
      [0, 1, 5, 4],
      [3, 7, 6, 2],
    ] as const)
      indices.push(a, b, c, a, c, d);
  } else {
    // Same latitudes and azimuths as the viewport's sphere and cylinder. Share topology at the seam.
    const segments = 24;
    const rings = kind === "sphere" ? 15 : 2;
    for (let row = 0; row < rings; row++) {
      const latitude = ((row + 1) * Math.PI) / 16 - Math.PI / 2;
      const y = kind === "sphere" ? 0.5 * Math.sin(latitude) : row - 0.5;
      const radius = kind === "sphere" ? 0.5 * Math.cos(latitude) : 0.5;
      for (let column = 0; column < segments; column++) {
        const angle = (2 * Math.PI * column) / segments;
        positions.push(radius * Math.sin(angle), y, radius * Math.cos(angle));
      }
    }
    for (let row = 0; row < rings - 1; row++)
      for (let i = 0; i < segments; i++) {
        const a = row * segments + i,
          b = row * segments + ((i + 1) % segments);
        indices.push(a, b, b + segments, a, b + segments, a + segments);
      }
    capStart = indices.length;
    const bottom = positions.length / 3,
      top = bottom + 1,
      last = (rings - 1) * segments;
    positions.push(0, -0.5, 0, 0, 0.5, 0);
    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      indices.push(bottom, next, i, last + i, last + next, top);
    }
    if (kind === "sphere") normals = positions.map((v) => 2 * v);
    else {
      normals = [];
      for (let i = 0; i < bottom; i++) normals.push(2 * positions[i * 3]!, 0, 2 * positions[i * 3 + 2]!);
      normals.push(0, -1, 0, 0, 1, 0);
    }
  }
  const surface = {
    name: "Surface",
    color: [215, 214, 210].map((s) => ((s / 255 + 0.055) / 1.055) ** 2.4),
    roughness: 0.88,
    metalness: 0,
    opacity: 1,
    clearcoat: 0,
    clearcoatRoughness: 0,
    ...(kind === "box" ? { flatShading: true } : {}),
  };
  return {
    format: "moss.stage-mesh/1",
    positions,
    indices,
    ...(normals ? { normals } : {}),
    materials: kind === "cylinder" ? [surface, { ...surface, name: "Caps", flatShading: true }] : [surface],
    groups:
      kind === "cylinder"
        ? [
            { start: 0, count: capStart, materialIndex: 0 },
            { start: capStart, count: indices.length - capStart, materialIndex: 1 },
          ]
        : [{ start: 0, count: indices.length, materialIndex: 0 }],
  };
}

export function modelingMeshSource(object: StageObject, projectMesh?: StageMeshData): StageMeshData {
  ensure(["box", "sphere", "cylinder"].includes(object.kind), "unsupported-modeling-object");
  if (!object.assetId) {
    ensure(!projectMesh, "unexpected-modeling-mesh");
    return primitive(object.kind as "box" | "cylinder" | "sphere");
  }
  if (projectMesh) {
    validateStageMesh(projectMesh);
    return projectMesh;
  }
  const prop = getPropMesh(object.assetId);
  ensure(prop, "missing-modeling-mesh");
  return {
    format: "moss.stage-mesh/1",
    positions: [...prop.positions],
    indices: [...prop.indices],
    materials: [...prop.materials],
    groups: prop.groups.map((group) => ({ ...group })),
  };
}
