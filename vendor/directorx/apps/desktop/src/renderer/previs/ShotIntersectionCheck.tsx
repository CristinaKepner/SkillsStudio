import { useEffect, useRef, useState } from "react";
import type { PenetrationEvent, SceneDocument, Shot, scanScenePenetrations } from "@dx/previs";
import { dx } from "../bridge";
import { SurfaceContactCheck } from "./SurfaceContactCheck";

type Scope = { projectId: string; branchId: string; nodeId: string; sceneId: string; revision: number };
type Result = Scope & ReturnType<typeof scanScenePenetrations>;
type Props = {
  scope: Scope;
  shot: Shot;
  scene: SceneDocument;
  timeUs: number;
  fps: number;
  pause(): void;
  seek(timeUs: number): void;
  tr(zh: string, en: string): string;
};
type CheckScope = "all" | "self";
type Summary = { scope: CheckScope; peak?: PenetrationEvent; missing: number; unsupported: number; truncated: boolean };
const selfPartLabels: Record<string, [string, string]> = {
  leftHand: ["左手", "left hand"],
  leftLowerArm: ["左前臂", "left forearm"],
  rightHand: ["右手", "right hand"],
  rightLowerArm: ["右前臂", "right forearm"],
  pelvis: ["骨盆", "pelvis"],
  torso: ["躯干", "torso"],
  chest: ["胸部", "chest"],
};

export function ShotIntersectionCheck({ scope, shot, scene, timeUs, fps, pause, seek, tr }: Props) {
  const [checking, setChecking] = useState<CheckScope | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function check(collisionScope: CheckScope) {
    if (checking) return;
    pause();
    setChecking(collisionScope);
    setSummary(null);
    setError("");
    try {
      const missing = new Set<string>(), unsupported = new Set<string>();
      let peak: PenetrationEvent | undefined, truncated = false;
      // Split on actual scene frame timestamps. Adjacent reads cover the same frames as one full-shot scan.
      const firstFrame = Math.ceil((shot.inUs - .5) * fps / 1e6);
      const endFrame = Math.ceil((shot.outUs - .5) * fps / 1e6);
      if (firstFrame >= endFrame) throw new Error(tr("这个镜头内没有可检查的导出帧。", "This shot contains no export frames."));
      for (let frame = firstFrame; frame < endFrame && active.current; frame += 30) {
        const next = Math.min(frame + 30, endFrame);
        const result = await dx().core.read({
          kind: "previs.collision-check", nodeId: scope.nodeId, sceneId: scope.sceneId, shotId: shot.id,
          collisionScope, ...(collisionScope === "self" ? { minDepthM: .02 } : {}),
          startUs: frame === firstFrame ? shot.inUs : Math.round(frame * 1e6 / fps),
          endUs: next === endFrame ? shot.outUs : Math.round(next * 1e6 / fps),
        }) as Result;
        if (!active.current) return;
        if (result.projectId !== scope.projectId || result.branchId !== scope.branchId ||
            result.nodeId !== scope.nodeId || result.sceneId !== scope.sceneId || result.revision !== scope.revision)
          throw new Error(tr("场次已更新，请重新检查。", "The scene changed. Run the check again."));
        const deepest = result.events[0];
        if (deepest && (!peak || deepest.peakDepthM > peak.peakDepthM)) peak = deepest;
        for (const id of result.unresolvedMeshIds) missing.add(id);
        for (const id of result.unsupportedActorIds) unsupported.add(id);
        truncated ||= result.truncated;
      }
      if (active.current) setSummary({ scope: collisionScope, peak, truncated, missing: missing.size, unsupported: unsupported.size });
    } catch (e) {
      if (active.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (active.current) setChecking(null);
    }
  }

  const peak = summary?.peak;
  const parts = peak?.kind === "actor-self" ? [peak.part, peak.otherPart].map(part => {
    const label = part && selfPartLabels[part];
    return label ? tr(...label) : part;
  }).join(" / ") : undefined;
  return <><div className="ref-actions" aria-busy={checking !== null}>
    <button type="button" data-testid="stage-collision-check" disabled={checking !== null} onClick={() => void check("all")}>
      {checking === "all" ? tr("正在检查…", "Checking…") : tr("检查本镜穿模", "Check shot intersections")}
    </button>
    <button type="button" data-testid="stage-self-collision-check" disabled={checking !== null} onClick={() => void check("self")}>
      {checking === "self" ? tr("正在检查…", "Checking…") : tr("检查自身穿模", "Check self-intersections")}
    </button>
    {summary && <span role="status" data-testid="stage-collision-result">
      {peak && parts ? tr(
        `最深自身交叠 ${(peak.peakDepthM * 100).toFixed(1)} cm · ${peak.characterName} · ${parts}`,
        `Deepest self-overlap ${(peak.peakDepthM * 100).toFixed(1)} cm · ${peak.characterName} · ${parts}`,
      ) : peak ? tr(
        `最深交叠 ${(peak.peakDepthM * 100).toFixed(1)} cm · ${peak.characterName} / ${peak.objectName}`,
        `Deepest overlap ${(peak.peakDepthM * 100).toFixed(1)} cm · ${peak.characterName} / ${peak.objectName}`,
      ) : summary.scope === "self"
        ? tr("未检出超过 2 cm 的自身交叠", "No self-overlap above 2 cm detected")
        : tr("未检出超过 4 cm 的交叠", "No overlap above 4 cm detected")}
      {summary.missing > 0 && tr(` · 未解析网格 ${summary.missing} 个`, ` · Unresolved meshes: ${summary.missing}`)}
      {summary.unsupported > 0 && tr(` · 未检测角色 ${summary.unsupported} 个`, ` · Unchecked actors: ${summary.unsupported}`)}
      {summary.truncated && tr(" · 部分区间结果已截断", " · Some interval results were truncated")}
    </span>}
    {peak && <button type="button" data-testid="stage-collision-peak" onClick={() => seek(peak.peakTimeUs)}>
      {tr(`跳到峰值 · 第 ${peak.peakFrame} 帧`, `Go to peak · frame ${peak.peakFrame}`)}
    </button>}
    {error && <span role="alert">{error}</span>}
  </div><SurfaceContactCheck scope={{ projectId: scope.projectId, branchId: scope.branchId, nodeId: scope.nodeId, sceneId: scope.sceneId }}
    scene={scene} timeUs={timeUs} shotId={timeUs >= shot.inUs && timeUs < shot.outUs ? shot.id : undefined} pause={pause} tr={tr} /></>;
}
