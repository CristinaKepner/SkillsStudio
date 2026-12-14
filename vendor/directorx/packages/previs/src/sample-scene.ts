import { createCamera, createObject, createRegion, createScene, newPrevisId } from "./defaults";
import type { SceneDocument, StageObject, Vec3 } from "./types";

/** An original, editable rehearsal set made only from built-in whitebox primitives. */
export function createSampleScene(sceneId = newPrevisId()): SceneDocument {
  const scene = createScene("排练室 · Rehearsal room", sceneId);
  const prop = (name: string, size: Vec3, position: Vec3, kind: StageObject["kind"] = "box") => {
    const object = createObject(kind, name);
    object.size = size;
    object.transform.position = position;
    scene.objects.push(object);
    return object;
  };

  prop("地板 · Floor", [12, 0.12, 10], [0, -0.06, 0], "ground").color = "#c6c7c9";
  prop("后墙 · Back wall", [12, 3.6, 0.16], [0, 1.8, -5]);
  prop("左墙 · Left wall", [0.16, 3.6, 10], [-6, 1.8, 0]);
  // The front is open. The doorway is three solids, not a hollow box collider.
  prop("门后墙段 · Door rear", [0.16, 3.6, 4], [6, 1.8, -3]);
  prop("门前墙段 · Door front", [0.16, 3.6, 3], [6, 1.8, 3.5]);
  prop("门楣 · Lintel", [0.16, 0.6, 3], [6, 3.3, 0.5]);
  prop("桌子 · Table", [2.2, 0.8, 1], [1.3, 0.4, -0.6]);
  prop("长凳 · Bench", [2, 0.5, 0.7], [-3.9, 0.25, -3]);
  prop("道具箱 · Crate", [0.9, 0.9, 0.9], [-4.6, 0.45, 1.8]);
  prop("杯子 · Cup", [0.16, 0.22, 0.16], [1.3, 0.91, -0.6], "cylinder").color = "#eeeff0";
  prop("练习球 · Ball", [0.6, 0.6, 0.6], [-3.9, 0.8, -3], "sphere").color = "#aeb3b8";

  const actor = prop("角色 A · Walker", [0.6, 1.8, 0.4], [-2.6, 0, 1], "character");
  actor.color = "#e0e1e2";
  actor.keyframes = [
    { timeUs: 0, position: [-2.6, 0, 1] },
    { timeUs: 3_000_000, position: [-0.6, 0, 1], ease: "smooth" },
    { timeUs: 8_000_000, position: [-0.6, 0, 1] },
  ];
  actor.poseKeyframes = [
    { timeUs: 0, pose: { rightUpperArm: [0, 0, 0] } },
    { timeUs: 4_000_000, pose: { rightUpperArm: [0, 0, -0.7], rightLowerArm: [-0.4, 0, 0] }, ease: "smooth" },
    { timeUs: 8_000_000, pose: { rightUpperArm: [0, 0, -0.7], rightLowerArm: [-0.4, 0, 0] } },
  ];
  const partner = prop("角色 B · Partner", [0.6, 1.8, 0.4], [3.2, 0, -1.6], "character");
  partner.color = "#b7bdc3";
  partner.poseKeyframes = [
    { timeUs: 0, pose: { leftUpperArm: [0, 0, 0] } },
    { timeUs: 3_000_000, pose: { leftUpperArm: [0, 0, 0.9], leftLowerArm: [-0.7, 0, 0] }, ease: "smooth" },
    { timeUs: 8_000_000, pose: { leftUpperArm: [0, 0, 0.9], leftLowerArm: [-0.7, 0, 0] } },
  ];

  const main = createRegion("表演区 · Main area");
  main.description = "拖动四侧或顶底调整范围；进入后测试受限飞行。 / Drag sides or height, then test constrained navigation.";
  main.vertices = [[-2.8, -3.5], [5.5, -3.5], [5.5, 1.8], [-2.8, 1.8]];
  main.maxY = 3.3;
  const passage = createRegion("L 形通道 · L passage");
  passage.description = "六个顶点的凹多边形；测试顶点移动、边界编辑和安全视点。 / A concave six-point region for vertex editing and safe views.";
  passage.vertices = [[-5.6, -4.4], [-3, -4.4], [-3, 2], [4.8, 2], [4.8, 4.6], [-5.6, 4.6]];
  passage.maxY = 3.3;
  scene.regions = [main, passage];

  const wide = createCamera("全景 · Wide");
  wide.position = [5.2, 3.1, 5.8];
  wide.target = [0, 1, -0.3];
  wide.fov = 55;
  const dolly = createCamera("推进 · Dolly");
  dolly.position = [3.8, 2.5, 5];
  dolly.target = [-0.6, 1, 1];
  dolly.motion = { type: "dolly", startUs: 2_000_000, endUs: 5_000_000, from: [3.8, 2.5, 5], to: [2.8, 1.9, 3.4] };
  const orbit = createCamera("环绕 · Orbit");
  orbit.position = [-0.6 + Math.sin(0.15) * 3.4, 1.9, 1 + Math.cos(0.15) * 3.4];
  orbit.target = [-0.6, 1, 1];
  orbit.motion = { type: "orbit", startUs: 5_000_000, endUs: 8_000_000, center: [-0.6, 1, 1], radius: 3.4, startAngle: 0.15, endAngle: 1.05 };
  scene.cameras = [wide, dolly, orbit];
  scene.shots = [
    { id: newPrevisId(), name: "01 全景入场 · Entrance", cameraId: wide.id, inUs: 0, outUs: 2_000_000, speed: 1 },
    { id: newPrevisId(), name: "02 推进手势 · Gesture", cameraId: dolly.id, inUs: 2_000_000, outUs: 5_000_000, speed: 1 },
    { id: newPrevisId(), name: "03 环绕观察 · Orbit", cameraId: orbit.id, inUs: 5_000_000, outUs: 8_000_000, speed: 1 },
  ];
  scene.planning = {
    goal: "白模功能练习：选中角色按 F 聚焦；调整姿态和路径；编辑矩形及 L 形区域；播放三镜并检查样帧。 / Practice focus, poses, paths, regions and three-shot previews.",
    beats: [
      { id: newPrevisId(), text: "角色 A 入场 · Walker enters", timeUs: 0, regionId: main.id },
      { id: newPrevisId(), text: "到位并示意 · Reach mark and gesture", timeUs: 3_000_000, regionId: main.id },
      { id: newPrevisId(), text: "环绕检查空间关系 · Orbit the blocking", timeUs: 5_000_000, regionId: passage.id },
    ],
    shotArrangement: "2 秒全景 → 3 秒推进 → 3 秒环绕，共 8 秒 / 2 s wide → 3 s dolly → 3 s orbit, 8 s total.",
  };
  scene.environment.background = "#d9dde0";
  scene.environment.groundSize = 40;
  return scene;
}
