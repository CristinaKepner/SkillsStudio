import { useEffect, useRef, useState, type DragEvent, type HTMLAttributes, type ReactNode, type RefObject } from "react";
import { getMotionAsset, type PrevisOperation, type SceneDocument } from "@dx/previs";
import { MotionDropFailure, motionDragAsset, motionDropOperation, motionPlacement, readMotionDrag, type MotionDropError, type MotionPlacement } from "./motion-drop";
import { snapTimelineTime, type TimelineClock } from "./timeline-model";

type Props = {
  scene: SceneDocument; clock: TimelineClock; duration: number; disabled: boolean; language: string;
  selectedId: string | null; timeUs: number; frame: number;
  scrollRef: RefObject<HTMLDivElement | null>; ownerKey?: HTMLElement | null; choreography: boolean;
  onApply?: (operations: PrevisOperation[]) => Promise<boolean>;
  onAdded: (objectId: string, sourceUs: number, displayUs: number) => void;
};
type Preview = MotionPlacement & { laneId: string; reason?: MotionDropError };
export interface TimelineMotionDrop {
  handlers: (objectId?: string, laneId?: string) => HTMLAttributes<HTMLDivElement> & { "data-motion-drop-object"?: string };
  preview: (objectId: string, laneId?: string) => ReactNode;
  message: string; busy: boolean;
}

export function useTimelineMotionDrop(props: Props): TimelineMotionDrop {
  const [preview, setPreview] = useState<Preview | null>(null), [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false), pending = useRef(false), mounted = useRef(true);
  const latest = useRef(props); latest.current = props;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => { setPreview(null); setMessage(""); }, [props.scene.sceneId, props.scene.revision, props.clock, props.disabled]);
  useEffect(() => {
    const documents = new Set([document, props.scrollRef.current?.ownerDocument].filter(Boolean) as Document[]);
    const clear = () => setPreview(null);
    for (const owner of documents) {
      owner.addEventListener("dragend", clear, true); owner.addEventListener("drop", clear, true);
      owner.defaultView?.addEventListener("blur", clear);
    }
    return () => { for (const owner of documents) {
      owner.removeEventListener("dragend", clear, true); owner.removeEventListener("drop", clear, true);
      owner.defaultView?.removeEventListener("blur", clear);
    } };
  }, [props.scrollRef, props.ownerKey, props.choreography]);
  const tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  const explain = (reason: MotionDropError) => ({
    invalid: tr("无效的动作素材，请从动作库重新拖入。", "Drag a valid animation from the library."),
    stale: tr("场次已变化，请重新拖入动作。", "The scene changed. Drag the animation again."),
    character: tr("请将动作放到兼容的角色轨道上。", "Drop the animation on a compatible character track."),
    range: tr("该时间点无法放置完整动作。", "The animation cannot be placed at this time."),
    overlap: tr("这段时间已有动作，请选择空白时间。", "An animation already occupies this time range."),
  })[reason];
  const at = (event: DragEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(props.duration, (event.clientX - rect.left) / rect.width * props.duration));
  };
  const handlers = (objectId?: string, laneId = objectId): ReturnType<TimelineMotionDrop["handlers"]> => {
    if (!objectId || props.scene.objects.find(object => object.id === objectId)?.kind !== "character") return {};
    return {
      "data-motion-drop-object": objectId,
      onDragOver: event => {
        const assetId = motionDragAsset([...event.dataTransfer.types]);
        if (!assetId || props.disabled || pending.current || !props.onApply) return;
        event.preventDefault(); event.stopPropagation();
        const timeUs = at(event);
        try {
          setPreview({ ...motionPlacement(props.scene, assetId, objectId, timeUs, props.clock), laneId: laneId! });
          setMessage("");
          event.dataTransfer.dropEffect = "copy";
        } catch (error) {
          const sourceUs = snapTimelineTime(timeUs, props.scene.exportSettings.fps);
          const reason = error instanceof MotionDropFailure ? error.reason : "invalid";
          setPreview({ objectId, assetId, laneId: laneId!, sourceUs, displayUs: sourceUs, displayDurationUs: getMotionAsset(assetId)!.durationUs, reason });
          setMessage(explain(reason));
          event.dataTransfer.dropEffect = "none";
        }
      },
      onDragLeave: event => {
        const related = event.relatedTarget as Node | null;
        if (!related || typeof related.nodeType !== "number" || !event.currentTarget.contains(related)) setPreview(null);
      },
      onDrop: event => {
        if (!motionDragAsset([...event.dataTransfer.types])) return;
        event.preventDefault(); event.stopPropagation(); setPreview(null);
        const current = latest.current;
        if (current.disabled || pending.current || !current.onApply) return;
        let drop: ReturnType<typeof motionDropOperation>;
        try { drop = motionDropOperation(current.scene, readMotionDrag(event.dataTransfer), objectId, at(event), current.clock); }
        catch (error) { setMessage(explain(error instanceof MotionDropFailure ? error.reason : "invalid")); return; }
        pending.current = true; setBusy(true); setMessage("");
        void Promise.resolve().then(() => current.onApply!([drop.operation])).then(saved => {
          if (!mounted.current) return;
          if (!saved) setMessage(tr("动作未保存，请重新拖入。", "Animation was not saved. Drag it again."));
          else if (latest.current.scene.sceneId === current.scene.sceneId && latest.current.clock === current.clock && !latest.current.disabled &&
            latest.current.selectedId === current.selectedId && latest.current.timeUs === current.timeUs && latest.current.frame === current.frame &&
            latest.current.scene.revision <= current.scene.revision + 1)
            latest.current.onAdded(objectId, drop.placement.sourceUs, drop.placement.displayUs);
        }).catch(error => { if (mounted.current) setMessage(String(error)); })
          .finally(() => { pending.current = false; if (mounted.current) setBusy(false); });
      },
    };
  };
  return { handlers, message, busy, preview: (objectId, laneId = objectId) => {
    if (!preview || preview.objectId !== objectId || preview.laneId !== laneId) return null;
    const asset = getMotionAsset(preview.assetId)!;
    const text = preview.reason ? explain(preview.reason) : `${tr(asset.nameZh, asset.name)} · ${(preview.sourceUs / 1e6).toFixed(2)} s`;
    return <span className={`stage-motion-drop-preview${preview.reason ? " invalid" : ""}`} data-testid="motion-drop-preview"
      style={{ left: `${preview.displayUs / props.duration * 100}%`, width: `${Math.max(0, Math.min(preview.displayDurationUs, props.duration - preview.displayUs)) / props.duration * 100}%` }}>
      <span>{text}</span>
    </span>;
  } };
}
