import { useState } from "react";
import { SURFACE_PROBE_PARTS, SURFACE_TARGET_PARTS, type SurfaceContactRequest,
  type SurfaceContactSample, type SurfaceProbePart, type SurfaceTargetPart } from "@dx/contracts";
import type { SceneDocument } from "@dx/previs";
import { dx } from "../bridge";
import "./surface-contact.css";

type Tr = (zh: string, en: string) => string;
type Props = {
  scope: Pick<SurfaceContactRequest, "projectId" | "branchId" | "nodeId" | "sceneId">;
  scene: SceneDocument;
  timeUs: number;
  shotId?: string;
  actorId?: string;
  pause(): void;
  tr: Tr;
};
const labels: Record<SurfaceTargetPart, [string, string]> = {
  body: ["全身", "Whole body"], torso: ["躯干", "Torso"], chest: ["胸部", "Chest"], pelvis: ["骨盆", "Pelvis"], head: ["头部", "Head"],
  leftHand: ["左手", "Left hand"], rightHand: ["右手", "Right hand"],
  leftForearm: ["左前臂", "Left forearm"], rightForearm: ["右前臂", "Right forearm"],
  leftFoot: ["左脚", "Left foot"], rightFoot: ["右脚", "Right foot"],
};
const unavailable: Record<Extract<SurfaceContactSample, { status: "unavailable" }>["reason"], [string, string]> = {
  "not-visible": ["当前帧的角色或目标不可见", "The actor or target is hidden at this frame"],
  "missing-mesh": ["目标网格不可用", "The target mesh is unavailable"],
  "not-skinned": ["该部位需要 L2 蒙皮", "This body region needs an L2 skin"],
  "empty-surface": ["所选部位的表面不可用", "The selected surface is unavailable"],
  "surface-too-large": ["目标网格过大", "The target surface is too large"],
};

export function SurfaceContactCheck({ scope, scene, timeUs, shotId, actorId, pause, tr }: Props) {
  const actors = scene.objects.filter(o => o.kind === "character");
  const [chosenActor, setActor] = useState("");
  const [sourcePart, setSourcePart] = useState<SurfaceProbePart>("rightHand");
  const [choice, setChoice] = useState("self");
  const [targetPart, setTargetPart] = useState<SurfaceTargetPart>("body");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sample, setSample] = useState<{ revision: number; value: SurfaceContactSample }>();
  const sourceActor = actorId ?? actors.find(actor => actor.id === chosenActor)?.id ?? actors[0]?.id;
  const targets = scene.objects.filter(o => o.kind !== "group" && o.id !== sourceActor);
  const targetObject = targets.find(o => `object:${o.id}` === choice);
  const targetChoice = choice === "ground" || targetObject ? choice : "self";
  const status = sample?.revision === scene.revision && sample.value.timeUs === timeUs ? sample.value : undefined;
  if (!sourceActor) return null;

  async function check() {
    if (!sourceActor || busy) return;
    pause();
    setBusy(true);
    setError("");
    setSample(undefined);
    try {
      const result = await dx().surfaceContact({
        ...scope, expectedSceneRevision: scene.revision, actorId: sourceActor, sourcePart, timesUs: [timeUs],
        ...(shotId && { shotId }),
        target: targetChoice === "ground" ? { kind: "ground" }
          : targetObject ? { kind: "object", objectId: targetObject.id, ...(targetObject.kind === "character" && { part: targetPart }) }
          : { kind: "object", objectId: sourceActor, part: "torso" },
      });
      if (result.samples[0]) setSample({ revision: result.revision, value: result.samples[0] });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const reset = () => { setSample(undefined); setError(""); };
  const gap = status && status.status !== "unavailable" ? (status.distanceM * 100).toFixed(2) : "";
  return <details className="surface-contact" data-testid="stage-surface-contact">
    <summary>{tr("检查表面接触", "Check surface contact")}</summary>
    <div className="surface-contact-fields" aria-busy={busy}>
      {!actorId && <label>{tr("角色", "Actor")}
        <select value={sourceActor} disabled={busy} onChange={e => { setActor(e.target.value); reset(); }}>
          {actors.map(actor => <option value={actor.id} key={actor.id}>{actor.name}</option>)}
        </select>
      </label>}
      <label>{tr("部位", "Body region")}
        <select value={sourcePart} disabled={busy} onChange={e => { setSourcePart(e.target.value as SurfaceProbePart); reset(); }}>
          {SURFACE_PROBE_PARTS.map(part => <option key={part} value={part}>{tr(...labels[part])}</option>)}
        </select>
      </label>
      <label>{tr("目标", "Target")}
        <select value={targetChoice} disabled={busy} onChange={e => { setChoice(e.target.value); setTargetPart("body"); reset(); }}>
          <option value="self">{tr("自身躯干", "Own torso")}</option>
          <option value="ground">{tr("默认地面", "Default floor")}</option>
          {targets.map(o => <option key={o.id} value={`object:${o.id}`}>{o.name}</option>)}
        </select>
      </label>
      {targetObject?.kind === "character" && <label>{tr("目标部位", "Target region")}
        <select value={targetPart} disabled={busy} onChange={e => { setTargetPart(e.target.value as SurfaceTargetPart); reset(); }}>
          {SURFACE_TARGET_PARTS.map(part => <option key={part} value={part}>{tr(...labels[part])}</option>)}
        </select>
      </label>}
      <button type="button" disabled={busy} data-testid="stage-surface-sample" onClick={() => void check()}>
        {busy ? tr("正在检查…", "Checking…") : tr("检查当前帧", "Check current frame")}
      </button>
      {status && <span role="status" data-testid="stage-surface-result">{status.status === "unavailable" ? tr(...unavailable[status.reason])
        : status.status === "intersects" ? tr("表面相交或接触", "Surfaces intersect or touch")
          : status.status === "contained" ? tr(`进入封闭目标 · 表面距离 ${gap} cm`, `Inside closed target · surface distance ${gap} cm`)
            : status.status === "near" ? tr(`接近 · 间距 ${gap} cm`, `Near · gap ${gap} cm`)
              : tr(`分离 · 间距 ${gap} cm`, `Separated · gap ${gap} cm`)}</span>}
      {error && <span role="alert">{error}</span>}
    </div>
  </details>;
}
