import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { evaluateScene, terrainObjectKind, type SceneDocument, type StageMeshData } from "@dx/previs";
import { prepareL2Mannequin } from "./load-l2-mannequin";
import { ProgramProjection } from "./projection";
import { bakePaint, bakeShore } from "./glb-terrain-material";

export interface SceneGlbOptions { scope: "terrain" | "scene"; water: boolean; dressing: boolean }

/** A sheared root needs a static mesh baked with the skin's current playhead pose. */
function posedGeometry(mesh: THREE.Mesh): THREE.BufferGeometry {
  const geometry = mesh.geometry.clone();
  if (!(mesh instanceof THREE.SkinnedMesh)) return geometry;
  const positions = geometry.getAttribute("position");
  const normals = geometry.getAttribute("normal");
  const vertex = new THREE.Vector3(), normal = new THREE.Vector3();
  const direction = new THREE.Vector4();
  for (let index = 0; index < positions.count; index++) {
    mesh.getVertexPosition(index, vertex);
    positions.setXYZ(index, vertex.x, vertex.y, vertex.z);
    if (normals) {
      direction.set(normals.getX(index), normals.getY(index), normals.getZ(index), 0);
      mesh.applyBoneTransform(index, direction);
      normal.set(direction.x, direction.y, direction.z).normalize();
      normals.setXYZ(index, normal.x, normal.y, normal.z);
    }
  }
  geometry.deleteAttribute("skinIndex");
  geometry.deleteAttribute("skinWeight");
  return geometry;
}

// glTF nodes must be decomposable to translation/rotation/scale. A rotated
// child of a nonuniformly scaled group can carry shear in its evaluated matrix.
function portableRoot(root:THREE.Group, cleanups:Array<()=>void>) {
  const trs=new THREE.Matrix4().compose(root.position,root.quaternion,root.scale);
  const sheared=trs.elements.some((v,i)=>Math.abs(v-root.matrix.elements[i]!)>1e-6*Math.max(1,Math.abs(v)));
  if (!sheared) return root;
  const group=new THREE.Group();
  group.name=root.name; group.userData={...root.userData};
  group.position.copy(root.position);
  const inverse=new THREE.Matrix4().makeTranslation(-root.position.x,-root.position.y,-root.position.z);
  root.traverseVisible(child=>{
    if (!(child instanceof THREE.Mesh)) return;
    const local=new THREE.Matrix4().multiplyMatrices(inverse,child.matrixWorld);
    const geometry=posedGeometry(child).applyMatrix4(local);
    if (local.determinant()<0) {
      if(!geometry.index)geometry.setIndex(Array.from({length:geometry.getAttribute("position").count},(_,i)=>i));
      const indices=geometry.index!;
      for(let i=0;i<indices.count;i+=3) {
        const b=indices.getX(i+1);indices.setX(i+1,indices.getX(i+2));indices.setX(i+2,b);
      }
    }
    const mesh=new THREE.Mesh(geometry,child.material);
    mesh.name=child.name;mesh.userData={...child.userData};group.add(mesh);
    cleanups.push(()=>geometry.dispose());
  });
  return group;
}

/** A metre-scale Y-up snapshot. Animated parents, bindings and action poses are sampled at the playhead. */
export async function buildSceneGlb(scene:SceneDocument, meshes:ReadonlyMap<string,StageMeshData>, timeUs:number, options:SceneGlbOptions, shotId?:string) {
  const frame=evaluateScene(scene,timeUs,{shotId});
  const source=new Map(scene.objects.map(o=>[o.id,o]));
  const projection=new ProgramProjection(), cleanups:Array<()=>void>=[];
  try {
    const selected=frame.objects.filter(o=>{
      if (!o.visible || o.kind==="group") return false;
      const original=source.get(o.id)!;
      const kind=terrainObjectKind(scene,original);
      if (kind==="water") return options.water;
      if (kind==="terrain" || original.kind==="ground" || options.scope==="scene") return true;
      return options.dressing && original.kind!=="character" && !original.binding && !original.keyframes.length;
    });
    if (selected.some(object => object.kind === "character")) await prepareL2Mannequin();
    projection.setMeshes(meshes,scene);
    projection.update({...frame,objects:selected,lights:[],environment:{...frame.environment,groundVisible:false,atmosphere:undefined}});
    const roots:THREE.Object3D[]=[];
    let lastYield=performance.now();
    for(const o of selected) {
      const root=projection.instances.get(o.id)!;
      const paint=o.assetId && meshes.get(o.assetId)?.terrainPaint;
      root.traverse(node=>{
        if (!(node instanceof THREE.Mesh) || !Array.isArray(node.material)) return;
        if (paint) cleanups.push(bakePaint(node,paint));
        else if (node.geometry.hasAttribute("shoreColor")) cleanups.push(bakeShore(node));
        for(const m of node.material) m.userData={};
      });
      roots.push(portableRoot(root,cleanups));
      if (performance.now()-lastYield>24) {
        await new Promise(resolve=>setTimeout(resolve,0));
        lastYield=performance.now();
      }
    }
    if(frame.environment.groundVisible) {
      const plane=new THREE.Mesh(new THREE.PlaneGeometry(frame.environment.groundSize,frame.environment.groundSize),
        new THREE.MeshStandardMaterial({color:frame.environment.groundColor,roughness:1}));
      plane.name="Ground plane";plane.rotation.x=-Math.PI/2;plane.position.y=-.015;
      plane.updateMatrixWorld();
      roots.push(plane);cleanups.push(()=>{plane.geometry.dispose();plane.material.dispose();});
    }
    if(!roots.length) throw new Error("glb-empty-selection");
    const output=new THREE.Scene();
    output.name=scene.name;
    output.userData={sceneId:scene.sceneId,revision:scene.revision,timeUs:frame.timeUs,metersPerUnit:1};
    for(const root of roots) {
      const parent=root.parent;
      output.add(root);
      if (parent) cleanups.push(()=>{parent.add(root);});
    }
    const exporter = new GLTFExporter();
    const buffer=await exporter.parseAsync(output,{binary:true,onlyVisible:true,trs:false});
    if(!(buffer instanceof ArrayBuffer))throw new Error("glb-serialization-failed");
    return buffer;
  } finally {
    for(const cleanup of cleanups.reverse())cleanup();
    projection.dispose();
  }
}
