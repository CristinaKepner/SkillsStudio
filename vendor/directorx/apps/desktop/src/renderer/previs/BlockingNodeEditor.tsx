import { useEffect, useState } from "react";
import { newPrevisId, type BlockingNode, type PrevisOperation, type SceneDocument, type StageObject, type TransformKeyframe } from "@dx/previs";

import type { MovementSegment } from "./movement-summary";

type Props = { actor: StageObject; scene: SceneDocument; node: TransformKeyframe; disabled: boolean; language: string;
  segment?: MovementSegment; onRetime(timeUs: number): Promise<boolean>;
  onApply(operations: PrevisOperation[]): Promise<boolean> };

export function BlockingNodeEditor({ actor, scene, node, language, disabled, segment, onRetime, onApply }: Props) {
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const current = node.blocking;
  const partners = scene.objects.filter(o => o.id !== actor.id && o.kind === "character");
  const options = partners.flatMap(o => o.keyframes.filter(k => k.position).map(k => ({ actor: o, node: k })));
  const saved = options.find(x => current?.cue && x.actor.id === current.cue.actorId && x.node.blocking?.id === current.cue.nodeId);
  const [selected, setSelected] = useState("");
  const [hold, setHold] = useState(String((current?.holdUs ?? 0) / 1e6));
  useEffect(() => setHold(String((current?.holdUs ?? 0) / 1e6)), [current?.holdUs]);
  const [delay, setDelay] = useState(String((current?.cue?.delayUs ?? 0) / 1e6));
  const optId = (x: typeof options[number]) => JSON.stringify([x.actor.id, x.node.timeUs]);
  const value = selected || (saved ? optId(saved) : options[0] ? optId(options[0]) : "");
  const target = options.find(x => optId(x) === value);
  const update = (actor: StageObject, node: TransformKeyframe, patch: Partial<BlockingNode>): PrevisOperation => ({
    op: "object.update", objectId: actor.id, patch: { keyframes: actor.keyframes.map(k => {
      if (k.timeUs !== node.timeUs) return k;
      const b: BlockingNode = { id: k.blocking?.id ?? newPrevisId(), ...k.blocking, ...patch };
      for (const key of ["gait", "mood", "lookAt", "cue", "seat", "lookCamera", "holdUs"] as const) if (b[key] === undefined) delete b[key];
      return { ...k, blocking: b };
    }) },
  });
  const change = (patch: Partial<BlockingNode>) => void onApply([update(actor, node, patch)]);
  const bind = () => {
    if (!target || !delay.trim() || !Number.isFinite(Number(delay)) || Number(delay) < 0) return;
    const nodeId = target.node.blocking?.id ?? newPrevisId();
    const ops: PrevisOperation[] = target.node.blocking ? [] : [update(target.actor, target.node, { id: nodeId })];
    ops.push(update(actor, node, { cue: { actorId: target.actor.id, nodeId, delayUs: Math.round(Number(delay) * 1e6) } }));
    void onApply(ops);
  };
  const estimateArrival = () => {
    if (!segment || !current?.gait) return;
    const pace = { sneak: .7, stroll: .95, walk: 1.35, brisk: 1.9, run: 3.6 }[current.gait];
    const hold = actor.keyframes.find(k => k.timeUs === segment.startUs)?.blocking?.holdUs ?? 0;
    void onRetime(segment.startUs + hold + Math.max(Math.ceil(1e6 / scene.exportSettings.fps), Math.round(segment.distanceMeters / pace * 1e6)));
  };
  return <fieldset className="stage-blocking-fields" disabled={disabled}>
    <legend>{tr("走位表演", "Blocking performance")}</legend>
    <label>{tr("走向此点", "Approach gait")}<select value={current?.gait ?? ""} onChange={e => change({ gait: e.target.value as BlockingNode["gait"] || undefined })}>
      <option value="">{tr("沿用姿态", "Keep pose")}</option><option value="sneak">{tr("蹲行", "Sneak")}</option><option value="stroll">{tr("慢走", "Stroll")}</option><option value="walk">{tr("步行", "Walk")}</option>
      <option value="brisk">{tr("快走", "Brisk walk")}</option><option value="run">{tr("疾步", "Hurry")}</option></select></label>
    {current?.gait && segment && !current.cue && <button type="button" onClick={estimateArrival}>{tr("按步态估算到达时间", "Time by walking pace")}</button>}
    <label>{tr("到达后停留（秒）", "Hold on arrival (seconds)")}<input type="number" min="0" step=".1" value={hold}
      onChange={e => setHold(e.target.value)} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onBlur={async () => {
        const holdUs = Math.round(Number(hold) * 1e6);
        if (!hold.trim() || !Number.isSafeInteger(holdUs) || holdUs < 0 || holdUs > 86_400_000_000
          || (holdUs !== (current?.holdUs ?? 0) && !await onApply([update(actor, node, { holdUs: holdUs || undefined })]))) setHold(String((current?.holdUs ?? 0) / 1e6));
      }} /></label>
    <label>{tr("体态", "Posture")}<select aria-label={tr("体态", "Posture")} value={current?.mood ?? ""} onChange={e => change({ mood: e.target.value as BlockingNode["mood"] || undefined })}>
      <option value="">{tr("自然", "Neutral")}</option><option value="relaxed">{tr("放松", "Relaxed")}</option>
      <option value="alert">{tr("警觉", "Alert")}</option><option value="dejected">{tr("失落", "Dejected")}</option></select></label>
    <label>{tr("注视", "Look at")}<select value={current?.lookCamera ? "c/" + current.lookCamera : current?.lookAt ? "o/" + current.lookAt : ""}
      onChange={e => { const key = e.target.value; change({ lookAt: key.startsWith("o/") ? key.slice(2) : undefined, lookCamera: key.startsWith("c/") ? key.slice(2) : undefined }); }}>
      <option value="">{tr("沿用朝向", "Use path facing")}</option>
      {scene.objects.filter(o => o.id !== actor.id && o.kind !== "ground" && o.kind !== "group").map(o => <option key={"o/" + o.id} value={"o/" + o.id}>{o.name}</option>)}
      {scene.cameras.map(c => <option key={"c/" + c.id} value={"c/" + c.id}>{tr("机位", "Camera")} · {c.name}</option>)}</select></label>
    {options.length > 0 && <>
      <label>{tr("跟随到达", "Arrival cue")}<select value={value} onChange={e => setSelected(e.target.value)}>
        {options.map(x => <option key={optId(x)} value={optId(x)}>{x.actor.name} · {(x.node.timeUs / 1e6).toFixed(2)} s</option>)}</select></label>
      <label>{tr("延迟（秒）", "Delay (seconds)")}<input type="number" min="0" max="86400" step="0.1" value={delay} onChange={e => setDelay(e.target.value)} /></label>
      <button type="button" disabled={!target || !delay.trim() || !Number.isFinite(Number(delay)) || Number(delay) < 0 || Number(delay) > 86400}
        onClick={bind}>{Number(delay) === 0 ? tr("同步到达", "Arrive together") : tr("在对方之后到达", "Arrive after partner")}</button>
    </>}
    {current?.seat && <button type="button" onClick={() => change({ seat: undefined })}>{tr("取消入座姿态", "Remove seated posture")}</button>}
    {saved && <><small>{saved.actor.name} · {(saved.node.timeUs / 1e6).toFixed(2)} s + {(current!.cue!.delayUs / 1e6).toFixed(2)} s</small>
      <button type="button" onClick={() => change({ cue: undefined })}>{tr("解除到达关联", "Unlink arrival")}</button></>}
  </fieldset>;
}
