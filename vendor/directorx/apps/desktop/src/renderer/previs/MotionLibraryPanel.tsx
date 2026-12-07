import { useEffect, useRef, useState } from "react";
import { PersonStanding, Plus } from "lucide-react";
import { createMotionEvent, isMotionCompatibleCharacter, listMotionAssets, type CharacterActionEvent, type MotionAsset, type PrevisOperation, type SceneDocument, type StageObject } from "@dx/previs";
import "./motion-library.css";
import { writeMotionDrag } from "./motion-drop";

type Props = {
  scene: SceneDocument; character: StageObject; timeUs: number; disabled: boolean;
  tr: (zh: string, en: string) => string;
  onApply: (operations: PrevisOperation[]) => Promise<boolean>;
  onAdded: (event: CharacterActionEvent) => void;
};

/** Catalog identity stays on the event; the library can later resolve downloaded assets by that ID. */
export function MotionLibraryPanel(props: Props) {
  const { scene, character, timeUs, disabled, tr } = props;
  const assets = listMotionAssets();
  const [busy, setBusy] = useState(false), [message, setMessage] = useState("");
  const busyRef = useRef(false), mounted = useRef(true);
  const dragged = useRef(false);
  const latest = useRef(props); latest.current = props;
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const compatible = isMotionCompatibleCharacter(character);
  const locked = disabled || busy || !compatible;
  const add = async (asset: MotionAsset) => {
    if (locked || busyRef.current) return;
    if (!Number.isSafeInteger(timeUs) || timeUs < 0 || timeUs + asset.durationUs > 86_400_000_000) {
      setMessage(tr("剩余时间放不下整个动作。请在时间线上选一个更早的位置。", "There is not enough time for this action. Choose an earlier time on the timeline.")); return;
    }
    const event = createMotionEvent(asset.id, timeUs);
    if ((character.actionEvents ?? []).some(other => other.motion && event.startUs < other.endUs && event.endUs > other.startUs)) {
      setMessage(tr("这段时间已有角色动作。请选择其他开始时间，或调整已有动作。", "This time already has an action. Choose a different start time or edit the existing action.")); return;
    }
    busyRef.current = true; setBusy(true); setMessage("");
    try {
      const saved = await props.onApply([{ op: "actionEvent.add", objectId: character.id, event }]);
      const current = latest.current;
      if (!mounted.current) return;
      if (!saved) setMessage(tr("动作未保存，请检查当前场次后重试。", "Animation was not saved. Check the current scene and retry."));
      else if (current.scene.sceneId === scene.sceneId && current.character.id === character.id && current.timeUs === timeUs && !current.disabled)
        current.onAdded(event);
    } catch (error) { if (mounted.current) setMessage(String(error)); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  return <section className="stage-motion-library" data-testid="stage-motion-library" aria-label={tr("角色动作库", "Character animation library")}>
    <div className="stage-motion-list">
      {assets.map(item => <button type="button" key={item.id} data-testid={`motion-asset-${item.id}`}
        aria-label={`${tr(item.nameZh, item.name)} · ${(item.durationUs / 1e6).toFixed(2)} s · ${tr("添加到时间线", "Add to timeline")}`}
        title={tr("点击添加，或拖到角色时间线上", "Click to add, or drag onto a character timeline")} disabled={locked} aria-busy={busy} draggable={!locked}
        onPointerDown={() => { dragged.current = false; }}
        onDragStart={event => {
          if (locked) { event.preventDefault(); return; }
          dragged.current = true;
          writeMotionDrag(event.dataTransfer, { version: 1, sceneId: scene.sceneId, revision: scene.revision, characterId: character.id, assetId: item.id });
        }}
        onClick={event => { if (dragged.current && event.detail > 0) { dragged.current = false; return; } dragged.current = false; void add(item); }}>
        <PersonStanding size={25} strokeWidth={1.5} aria-hidden="true" />
        <span className="stage-motion-card-info"><strong>{tr(item.nameZh, item.name)}</strong><small>{(item.durationUs / 1e6).toFixed(2)} s</small></span>
        <span className="stage-motion-card-add" data-testid="stage-motion-apply" aria-hidden="true"><Plus size={16} /></span>
      </button>)}
    </div>
    {!compatible && <p role="status">{tr("当前角色骨骼不兼容此动作。请使用内置白模角色。", "This skeleton is incompatible. Use a built-in whitebox character.")}</p>}
    {message && <p role="status" className="stage-motion-message">{message}</p>}
  </section>;
}
