import { useState } from "react";
import * as THREE from "three";
import { SVGRenderer } from "three/addons/renderers/SVGRenderer.js";
import { STAGE_PATH_PRESETS, type StagePathPreset } from "@dx/previs";
import { disposeTree } from "./projection";
import { pathStyleSample } from "./path-style-sample";

// Each stock preview is rendered once with the real mesh. SVGRenderer uses no WebGL context.
const thumbnails = new Map<string, string>();
function thumbnail(preset: StagePathPreset) {
  const cached = thumbnails.get(preset.id);
  if (cached) return cached;
  const sample = pathStyleSample(preset, preset.width, preset.wallHeight);
  if (!sample) return undefined;
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xffffff, .76);
  key.position.set(-4, 7, 2);
  scene.add(sample, key, new THREE.AmbientLight(0x888888));
  try {
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, .01, 1000);
    const bounds = new THREE.Box3().setFromObject(sample);
    const center = bounds.getCenter(new THREE.Vector3());
    camera.position.copy(center).add(new THREE.Vector3(4, preset.kind === "road" ? 6 : 3, 8).normalize().multiplyScalar(200));
    camera.lookAt(center);
    camera.updateMatrixWorld();
    const size = bounds.applyMatrix4(camera.matrixWorldInverse).getSize(new THREE.Vector3());
    const aspect = 1.75;
    camera.top = Math.max(size.y, size.x / aspect) * .58;
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    const renderer = new SVGRenderer();
    renderer.setSize(140, 80);
    renderer.setPrecision(2);
    renderer.overdraw = .2;
    renderer.render(scene, camera);
    renderer.domElement.style.backgroundColor = "transparent";
    const source = "data:image/svg+xml," + encodeURIComponent(new XMLSerializer().serializeToString(renderer.domElement));
    thumbnails.set(preset.id, source);
    return source;
  } finally {
    disposeTree(sample);
  }
}

export function PathStyleCards({ selected, onSelect, tr }: {
  selected: StagePathPreset;
  onSelect(preset: StagePathPreset): void;
  tr(zh: string, en: string): string;
}) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const choices = STAGE_PATH_PRESETS.filter(p => p.kind === selected.kind &&
    [p.name, p.nameEn].some(name => name.toLowerCase().includes(query)));
  const searchLabel = tr("搜索样式", "Search styles");
  return <div className="stage-terrain-library">
    <input type="search" aria-label={searchLabel} placeholder={searchLabel} value={search}
      onChange={event => setSearch(event.target.value)} />
    <div className="stage-terrain-cards stage-path-cards" role="group" aria-label={tr("道路与墙样式", "Road and wall styles")}>
      {choices.map(preset => <button type="button" key={preset.id} aria-pressed={selected.id === preset.id}
        title={tr(preset.name, preset.nameEn)} onClick={() => onSelect(preset)}>
        <img alt="" src={thumbnail(preset)} />
        <span>{tr(preset.name, preset.nameEn)}</span>
      </button>)}
    </div>
    {!choices.length && <p className="stage-terrain-help">{tr("没有匹配的样式", "No matching styles")}</p>}
  </div>;
}
