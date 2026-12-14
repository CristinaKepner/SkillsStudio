// Offline renderer for the immutable Cinemap catalog. Input is the same GLB or terrain mesh placed by the app.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const width = 320, height = 240;
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setSize(width, height);
renderer.setClearColor(0, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMappingExposure = 0.9;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
scene.environment = pmrem.fromScene(room).texture;
scene.environmentIntensity = 0.18;
room.dispose();
pmrem.dispose();
scene.add(new THREE.HemisphereLight(0xf3f8ff, 0xab9a8a, 0.42));
const key = new THREE.DirectionalLight(0xfff3df, 2.15);
key.position.set(-2.8, 4.3, 3.6);
key.castShadow = true;
Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.1, bottom: -1.1, near: 0.1, far: 12 });
key.shadow.camera.updateProjectionMatrix();
key.shadow.mapSize.set(512, 512);
key.shadow.bias = -0.00025;
key.shadow.normalBias = 0.0015;
scene.add(key);
const rim = new THREE.DirectionalLight(0xdbe6ff, 0.51);
rim.position.set(2.6, 2.4, -2.6);
scene.add(rim);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.16 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 12);
const manager = new THREE.LoadingManager();
manager.setURLModifier(() => { throw new Error("Unexpected external GLB resource"); });
const loader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
const output = document.createElement("canvas");
output.width = width;
output.height = height;
const ctx = output.getContext("2d", { willReadFrequently: true });
const backdrop = ctx.createLinearGradient(0, 0, width * 0.18, height);
backdrop.addColorStop(0, "#495762");
backdrop.addColorStop(1, "#28343d");

function terrainObject(data, size) {
  const mesh = JSON.parse(new TextDecoder().decode(data));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(mesh.positions, 3));
  geometry.setIndex(mesh.indices);
  if (mesh.normals) geometry.setAttribute("normal", new THREE.Float32BufferAttribute(mesh.normals, 3));
  else geometry.computeVertexNormals();
  for (const group of mesh.groups) geometry.addGroup(group.start, group.count, group.materialIndex);
  const materials = mesh.materials.map(m => new THREE.MeshStandardMaterial({
    color: new THREE.Color().fromArray(m.color), roughness: m.roughness, metalness: m.metalness,
    side: THREE.DoubleSide, opacity: m.opacity, transparent: m.opacity < 1,
  }));
  const object = new THREE.Mesh(geometry, materials);
  object.scale.fromArray(size);
  return object;
}

// Include all transformed vertices and GPU instances when fitting the camera. A diagonal
// rod can occupy a small fraction of a world-axis AABB projected onto the view plane.
function eachVertex(root, visit) {
  const p = new THREE.Vector3(), local = new THREE.Matrix4(), world = new THREE.Matrix4();
  root.updateMatrixWorld(true);
  root.traverseVisible(node => {
    if (!node.isMesh) return;
    const pos = node.geometry.getAttribute("position");
    for (let i = 0; i < (node.isInstancedMesh ? node.count : 1); i++) {
      if (node.isInstancedMesh) {
        node.getMatrixAt(i, local);
        world.multiplyMatrices(node.matrixWorld, local);
      } else world.copy(node.matrixWorld);
      for (let j = 0; j < pos.count; j++) visit(p.fromBufferAttribute(pos, j).applyMatrix4(world));
    }
  });
}

window.renderAsset = async ({ encoded, kind, size }) => {
  const bytes = Uint8Array.fromBase64(encoded);
  const asset = kind === "terrain" ? terrainObject(bytes, size) : (await loader.parseAsync(bytes.buffer, "")).scene;
  const root = new THREE.Group();
  root.add(asset);
  const bounds = new THREE.Box3();
  eachVertex(root, p => bounds.expandByPoint(p));
  const span = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
  const longest = Math.max(span.x, span.y, span.z);
  if (!(longest > 0)) throw new Error("Empty model bounds");
  root.scale.setScalar(1 / longest);
  root.position.copy(center).multiplyScalar(-1 / longest);
  floor.position.y = (bounds.min.y - center.y) / longest - 0.002;
  const materials = new Set(), geometries = new Set();
  asset.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = node.receiveShadow = true;
    geometries.add(node.geometry);
    for (const m of [].concat(node.material)) {
      // Two-sided display also shows authored single-sheet cards from the chosen studio view.
      m.side = THREE.DoubleSide;
      if (m.transparent) m.opacity = Math.max(0.45, m.opacity);
      materials.add(m);
    }
  });
  scene.add(root);
  try {
    const broadZ = span.z > span.x * 1.4;
    const elevation = kind === "interior" ? 1.95 : span.y < longest * 0.13 ? 1.05 : 0.59;
    camera.position.set(broadZ ? 1.12 : 0.72, elevation, broadZ ? 0.72 : 1.12).normalize().multiplyScalar(4);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const projected = new THREE.Box3();
    eachVertex(root, p => projected.expandByPoint(p.applyMatrix4(camera.matrixWorldInverse)));
    const cx = (projected.min.x + projected.max.x) / 2, cy = (projected.min.y + projected.max.y) / 2;
    const half = Math.max((projected.max.x - projected.min.x) * height / width, projected.max.y - projected.min.y) * 0.56;
    camera.left = cx - half * width / height;
    camera.right = cx + half * width / height;
    camera.bottom = cy - half;
    camera.top = cy + half;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(renderer.domElement, 0, 0);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    let occupied = 0;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 85) occupied++;
    if (occupied < 12) throw new Error("No visible model silhouette");
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = backdrop;
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = "source-over";
    return output.toDataURL("image/webp", 0.9).split(",")[1];
  } finally {
    scene.remove(root);
    geometries.forEach(g => g.dispose());
    materials.forEach(m => m.dispose());
    asset.traverse(node => { if (node.isInstancedMesh) node.dispose(); });
  }
};
