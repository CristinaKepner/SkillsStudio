import * as THREE from "three";
import { decodeTerrainWeights, sampleTerrainPaintColor, type TerrainPaintMap } from "@dx/previs";

function texture(bytes: Uint8Array<ArrayBuffer>, width: number, height: number, format: THREE.PixelFormat) {
  const t = new THREE.DataTexture(bytes, width, height, format);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** The physical material and the editor/export camera share the same filtered
 * splat map. A zero-weight texel leaves the original per-face material intact. */
export function terrainPaintPixels(map: TerrainPaintMap) {
  const { columns, rows, layers, frame: [originX, originZ, dx, dz] } = map;
  // Include an unpainted texel around the crop. Clamp-to-edge sampling then
  // yields zero outside a painted rectangle, even on large merged triangles.
  const left = Math.max(0, Math.min(...layers.map(l => l.left)) - 1);
  const top = Math.max(0, Math.min(...layers.map(l => l.top)) - 1);
  const width = Math.min(columns, Math.max(...layers.map(l => l.left + l.width)) + 1) - left;
  const height = Math.min(rows, Math.max(...layers.map(l => l.top + l.height)) + 1) - top;
  const count = width * height;
  const hasCoat = layers.some(l => l.material.clearcoat > 0);
  const translucent = layers.some(l => l.material.opacity < 1);
  const color = new Uint8Array(count * 4);
  const surface = new Uint8Array(count * 4);
  const transparency = translucent ? new Uint8Array(count) : null;
  for (const layer of layers) {
    const weights = decodeTerrainWeights(layer.weights), m = layer.material;
    const physical = [m.roughness, m.metalness, m.clearcoat, m.clearcoatRoughness];
    for (let z = 0; z < layer.height; z++) for (let x = 0; x < layer.width; x++) {
      const i = (z + layer.top - top) * width + x + layer.left - left;
      const a = weights[z * layer.width + x]!;
      if (!a) continue;
      // The persisted weights already include occlusion by later strokes.
      const rgb = sampleTerrainPaintColor(m, originX + (x + layer.left)*dx, originZ + (z + layer.top)*dz, Math.max(dx, dz));
      for (let channel = 0; channel < 3; channel++)
        color[i*4+channel] = Math.min(255, color[i*4+channel]! + Math.round(a * rgb[channel]!));
      color[i*4+3] = Math.min(255, color[i*4+3]! + a);
      for (let channel = 0; channel < 4; channel++)
        surface[i*4+channel] = Math.min(255, surface[i*4+channel]! + Math.round(a * physical[channel]!));
      if (transparency) transparency[i] = Math.min(255, transparency[i]! + Math.round(a * (1-m.opacity)));
    }
  }
  return { color, surface, transparency, translucent, hasCoat, columns, rows, left, top, width, height };
}

export function terrainPaintTextures(map: TerrainPaintMap) {
  const { color, surface, transparency, translucent, hasCoat, columns, rows, left, top, width, height } = terrainPaintPixels(map);
  const colorMap = texture(color, width, height, THREE.RGBAFormat);
  const surfaceMap = texture(surface, width, height, THREE.RGBAFormat);
  const transparencyMap = transparency ? texture(transparency, width, height, THREE.RedFormat) : null;
  // Stage mesh XZ ranges from -.5 to +.5. The centres of the first/last
  // texels coincide with the shared tile edges, regardless of crop size.
  const uv = new THREE.Vector4((columns-1)/width, (rows-1)/height, (.5-left)/width, (.5-top)/height);
  return {
    apply(material: THREE.MeshPhysicalMaterial) {
      const useColor = { value: 1 };
      material.userData.terrainPaintColor = useColor;
      if (hasCoat && material.clearcoat === 0) material.clearcoat = Number.EPSILON;
      if (translucent) { material.transparent = true; material.depthWrite = false; }
      material.customProgramCacheKey = () => translucent ? "terrain-splat-alpha" : "terrain-splat";
      material.onBeforeCompile = shader => {
        shader.uniforms.terrainPaintUv = { value: uv };
        shader.uniforms.terrainPaintColorMap = { value: colorMap };
        shader.uniforms.terrainPaintSurfaceMap = { value: surfaceMap };
        shader.uniforms.terrainPaintUseColor = useColor;
        shader.vertexShader = 'uniform vec4 terrainPaintUv;\nvarying vec2 vTerrainPaintUv;\n' + shader.vertexShader.replace(
          "#include <begin_vertex>", "#include <begin_vertex>\nvTerrainPaintUv = (position.xz + 0.5) * terrainPaintUv.xy + terrainPaintUv.zw;");
        const getAlpha = translucent ? "texture2D(terrainPaintTransparencyMap, vTerrainPaintUv).r" : "0.0";
        if (translucent) shader.uniforms.terrainPaintTransparencyMap = { value: transparencyMap };
        shader.fragmentShader = (translucent ? 'uniform sampler2D terrainPaintTransparencyMap;\n' : '') +
          'uniform sampler2D terrainPaintColorMap, terrainPaintSurfaceMap;\nuniform float terrainPaintUseColor;\nvarying vec2 vTerrainPaintUv;\n' +
          shader.fragmentShader.replace("#include <color_fragment>", `#include <color_fragment>
            vec4 paint = texture2D(terrainPaintColorMap, vTerrainPaintUv);
            vec4 paintedSurface = texture2D(terrainPaintSurfaceMap, vTerrainPaintUv);
            float baseWeight = 1.0 - paint.a;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * baseWeight + paint.rgb, terrainPaintUseColor);
            diffuseColor.a = diffuseColor.a * baseWeight + paint.a - ${getAlpha};`)
          .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>
            roughnessFactor = roughnessFactor * baseWeight + paintedSurface.r;
            metalnessFactor = metalnessFactor * baseWeight + paintedSurface.g;`)
          .replace("#include <lights_physical_fragment>", THREE.ShaderChunk.lights_physical_fragment
            .replace("material.clearcoat = clearcoat;", "material.clearcoat = clearcoat * baseWeight + paintedSurface.b;")
            .replace("material.clearcoatRoughness = clearcoatRoughness;", "material.clearcoatRoughness = clearcoatRoughness * baseWeight + paintedSurface.a;"));
      };
    },
    dispose() { colorMap.dispose(); surfaceMap.dispose(); transparencyMap?.dispose(); },
  };
}
