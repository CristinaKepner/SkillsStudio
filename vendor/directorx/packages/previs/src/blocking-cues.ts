import type { SceneDocument, TransformKeyframe } from "./types";

/** Resolve the final transaction as a graph before moving anything. Node IDs are local to each actor. */
export function resolveBlockingCues(scene: SceneDocument, previous?: SceneDocument): void {
  const actors = new Map(scene.objects.map(actor => [actor.id, actor]));
  const nodes = new Map<string, Map<string, TransformKeyframe>>();
  for (const actor of scene.objects) for (const key of actor.keyframes) {
    if (!key.blocking) continue;
    let actorNodes = nodes.get(actor.id);
    if (!actorNodes) nodes.set(actor.id, actorNodes = new Map());
    if (actorNodes.has(key.blocking.id)) throw new Error("Duplicate blocking node / 走位节点 ID 重复");
    actorNodes.set(key.blocking.id, key);
  }
  if (!nodes.size) return;
  const visited = new Map<TransformKeyframe, number>(), visiting = new Set<TransformKeyframe>();
  const resolve = (actorId: string, key: TransformKeyframe): number => {
    if (visited.has(key)) return visited.get(key)!;
    if (visiting.has(key)) throw new Error("Circular blocking cue / 对戏到达关系形成循环");
    visiting.add(key);
    let time = key.timeUs;
    const cue = key.blocking?.cue;
    if (cue) {
      const target = nodes.get(cue.actorId)?.get(cue.nodeId);
      if (!target) {
        const oldActor = previous?.objects.find(actor => actor.id === actorId);
        const oldCue = oldActor?.keyframes.find(k => k.blocking?.id === key.blocking?.id)?.blocking?.cue;
        if (oldCue?.actorId === cue.actorId && oldCue.nodeId === cue.nodeId) delete key.blocking!.cue;
        else throw new Error("Missing blocking partner node / 对方走位节点不存在");
      } else {
        const old = previous?.objects.find(o => o.id === actorId)?.keyframes.find(k => k.blocking?.id === key.blocking?.id);
        if (old?.blocking?.cue && old.timeUs !== key.timeUs && old.blocking.cue.actorId === cue.actorId && old.blocking.cue.nodeId === cue.nodeId &&
            old.blocking.cue.delayUs === cue.delayUs && key.timeUs !== resolve(cue.actorId, target) + cue.delayUs)
          throw new Error("Unlink the arrival or change its delay first / 请先解除到达关联或修改延迟");
        if (actorId === cue.actorId) throw new Error("Choose another actor / 请选择另一角色");
        time = resolve(cue.actorId, target) + cue.delayUs;
        if (!Number.isSafeInteger(time) || !Number.isSafeInteger(cue.delayUs) || cue.delayUs < 0 || time > 86_400_000_000)
          throw new Error("Invalid blocking delay / 对戏延迟超出时间范围");
        if (!previous && time !== key.timeUs) throw new Error("Inconsistent blocking arrival / 对戏到达时间不一致");
      }
    }
    visiting.delete(key); visited.set(key, time);
    return time;
  };
  for (const [actorId, keys] of nodes) for (const key of keys.values()) resolve(actorId, key);
  if (!previous) return;
  for (const actorId of nodes.keys()) {
    const actor = actors.get(actorId)!;
    const changed = actor.keyframes.filter(key => visited.has(key) && visited.get(key) !== key.timeUs);
    if (!changed.length) continue;
    let last = -1;
    const occupied = new Set<number>();
    for (const key of actor.keyframes) {
      const next = visited.get(key) ?? key.timeUs;
      if (occupied.has(next) || (key.position && next <= last)) throw new Error("Arrival conflicts with an existing point / 新到达时间与现有节点冲突");
      if (key.position) last = next;
      occupied.add(next);
    }
    // The editor retimes an entire transform key, including co-authored rotation and scale.
    for (const key of changed) key.timeUs = visited.get(key)!;
    actor.keyframes.sort((a, b) => a.timeUs - b.timeUs);
  }
}
