import { createSampleScene, type PrevisOperation, type SceneDocument } from "@dx/previs";

/** Only call for the dedicated practice scene (or an untouched default), never authored user work. */
export function tutorialSceneOperations(scene: SceneDocument, language: string): PrevisOperation[] {
  const zh = language.startsWith("zh"), sample = createSampleScene(scene.sceneId);
  const localized = (text: string) => {
    const parts = text.split(" · "); return zh ? parts[0]! : parts.at(-1)!;
  };
  sample.name = zh ? "导演台入门 · 练习场次" : "Stage tutorial · Practice scene";
  for (const object of sample.objects) object.name = localized(object.name);
  const characters = sample.objects.filter(object => object.kind === "character");
  characters.forEach((actor, index) => {
    actor.name = zh ? `角色 ${index ? "B" : "A"}` : `Performer ${index ? "B" : "A"}`;
    actor.color = index ? "#c66d63" : "#5b8fd6";
    actor.keyframes = []; actor.poseKeyframes = []; actor.pose = {}; actor.actionEvents = [];
    delete actor.action;
  });
  // Start at the sample's filmed mark, but leave every route and body motion for the user to author.
  characters[0]!.transform.position = [-0.6, 0, 1];
  for (const camera of sample.cameras) camera.name = localized(camera.name);
  for (const shot of sample.shots) shot.name = localized(shot.name);
  for (const region of sample.regions) {
    region.name = localized(region.name);
    region.description = zh ? "可编辑的练习区域；进入后仍可自由移动视角。" : "An editable practice region; the view remains free to move outside it.";
  }
  sample.lights.forEach((light, index) => { light.name = zh ? (index ? "补光" : "主光") : (index ? "Fill" : "Key"); });
  sample.planning = {
    goal: zh ? "规划角色动线，添加 Walking 动作，编排人物事件并预演镜头。" : "Plan character routes, add Walking motions, coordinate the cast, and preview camera shots.",
    beats: [],
    shotArrangement: zh ? "2 秒全景 → 3 秒推进 → 3 秒环绕，共 8 秒。" : "2 s wide → 3 s dolly → 3 s orbit, 8 s total.",
  };
  const operations: PrevisOperation[] = [
    // Remove references first. Deleting a parent already deletes its descendants; only delete roots.
    ...scene.shots.map((shot): PrevisOperation => ({ op: "shot.delete", shotId: shot.id })),
    ...scene.tasks.map((task): PrevisOperation => ({ op: "task.delete", taskId: task.id })),
    ...scene.regions.map((region): PrevisOperation => ({ op: "region.delete", regionId: region.id })),
    ...scene.objects.filter(object => !object.parentId).map((object): PrevisOperation => ({ op: "object.delete", objectId: object.id })),
    ...scene.cameras.map((camera): PrevisOperation => ({ op: "camera.delete", cameraId: camera.id })),
    ...scene.lights.map((light): PrevisOperation => ({ op: "light.delete", lightId: light.id })),
    ...sample.objects.map((object): PrevisOperation => ({ op: "object.add", object })),
    ...sample.cameras.map((camera): PrevisOperation => ({ op: "camera.add", camera })),
    ...sample.regions.map((region): PrevisOperation => ({ op: "region.add", region })),
    ...sample.shots.map((shot): PrevisOperation => ({ op: "shot.add", shot })),
    ...sample.lights.map((light): PrevisOperation => ({ op: "light.add", light })),
    ...sample.tasks.map((task): PrevisOperation => ({ op: "task.add", task })),
    { op: "environment.set", environment: sample.environment },
    { op: "planning.set", planning: sample.planning },
    { op: "exportSettings.set", settings: sample.exportSettings },
    { op: "scene.rename", name: sample.name },
  ];
  if (operations.length > 100) throw new Error(zh
    ? "继承内容过多，请创建不继承原场景的空白练习场次。"
    : "Too much inherited content. Create an empty practice scene without inheriting the original scene.");
  return operations;
}
