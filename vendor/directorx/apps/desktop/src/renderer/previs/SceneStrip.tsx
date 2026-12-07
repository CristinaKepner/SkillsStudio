import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from "react";
import "./scene-strip.css";

type Placement = "before" | "after";
type DropPosition = { sceneId: string; placement: Placement };
type RenameDraft = { sceneId: string; name: string; saving: boolean; error: string | null };

type SceneStripProps = {
  scenes: readonly { sceneId: string; name: string }[];
  activeSceneId: string;
  editingDisabled?: boolean;
  onSelect: (sceneId: string) => void;
  onReorder: (sourceId: string, targetId: string, placement: Placement) => void;
  onRename: (sceneId: string, name: string) => Promise<boolean>;
  tr: (zh: string, en: string) => string;
};

function dropPosition(event: DragEvent<HTMLButtonElement>, sceneId: string): DropPosition {
  const { left, width } = event.currentTarget.getBoundingClientRect();
  return { sceneId, placement: event.clientX < left + width / 2 ? "before" : "after" };
}

export function SceneStrip({ scenes, activeSceneId, onSelect, onReorder, onRename, editingDisabled, tr }: SceneStripProps) {
  const stripRef = useRef<HTMLDivElement>(null);
  const activeRef = useRef<HTMLButtonElement>(null);
  const draggedScene = useRef<string | null>(null);
  const selectionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const renameRef = useRef<RenameDraft | null>(null);
  const [rename, setRename] = useState<RenameDraft | null>(null);
  const [drop, setDrop] = useState<DropPosition | null>(null);
  const canReorder = scenes.length > 1 && !editingDisabled;
  const activeIndex = scenes.findIndex(({ sceneId }) => sceneId === activeSceneId);

  function cancelSelection() {
    if (selectionTimer.current !== null) clearTimeout(selectionTimer.current);
    selectionTimer.current = null;
  }

  function changeRename(next: RenameDraft | null) {
    // Ref updates prevent Enter followed by blur from submitting twice.
    renameRef.current = next;
    setRename(next);
  }

  function beginRename(sceneId: string, name: string) {
    if (editingDisabled || renameRef.current?.saving) return;
    cancelSelection();
    clearDrag();
    changeRename({ sceneId, name, saving: false, error: null });
  }

  async function commitRename() {
    const draft = renameRef.current;
    if (!draft || draft.saving) return;
    const name = draft.name.trim();
    if (!name) {
      changeRename({ ...draft, error: tr("场次名称不能为空", "Scene name cannot be empty") });
      nameInput.current?.focus();
      return;
    }
    if (name === scenes.find(scene => scene.sceneId === draft.sceneId)?.name) {
      changeRename(null);
      return;
    }
    const pending = { ...draft, name, saving: true, error: null };
    changeRename(pending);
    let saved = false;
    try { saved = await onRename(draft.sceneId, name); }
    catch { /* Keep the draft available when the scene changes or saving fails. */ }
    if (renameRef.current !== pending) return;
    changeRename(saved ? null : { ...pending, saving: false, error: tr("未能保存，请重试", "Could not save. Please try again.") });
  }

  useEffect(() => () => {
    cancelSelection();
    renameRef.current = null;
  }, []);

  useEffect(() => {
    if (rename && !rename.saving) {
      nameInput.current?.focus();
      if (!rename.error) nameInput.current?.select();
    }
  }, [rename?.sceneId, rename?.saving]);

  useEffect(() => {
    const strip = stripRef.current;
    const active = activeRef.current;
    if (!strip || !active) return;
    const visible = strip.getBoundingClientRect();
    const button = active.getBoundingClientRect();
    if (button.left < visible.left) strip.scrollLeft += button.left - visible.left;
    else if (button.right > visible.right) strip.scrollLeft += button.right - visible.right;
  }, [activeSceneId, activeIndex]);

  function clearDrag() {
    draggedScene.current = null;
    setDrop(null);
  }

  function reorderWithKeyboard(event: KeyboardEvent<HTMLButtonElement>, sourceId: string, index: number) {
    if (!canReorder || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const moveLeft = event.key === "ArrowLeft";
    if (!moveLeft && event.key !== "ArrowRight") return;
    event.preventDefault();
    event.stopPropagation();
    const target = scenes[index + (moveLeft ? -1 : 1)];
    if (target) onReorder(sourceId, target.sceneId, moveLeft ? "before" : "after");
  }

  return (
    <div
      className="stage-scene-strip"
      role="group"
      aria-label={tr("场次", "Scenes")}
      ref={stripRef}
      onDragOver={(event) => {
        if (!draggedScene.current) return;
        const strip = event.currentTarget;
        const { left, right } = strip.getBoundingClientRect();
        if (event.target === strip) setDrop(null);
        if (event.clientX < left + 16) strip.scrollLeft -= 12;
        else if (event.clientX > right - 16) strip.scrollLeft += 12;
      }}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDrop(null);
      }}
    >
      {scenes.map(({ sceneId, name }, index) => {
        const active = sceneId === activeSceneId;
        if (rename?.sceneId === sceneId) return <div key={sceneId} className="stage-scene-rename">
          <input ref={nameInput} className="stage-scene-name-input" value={rename.name}
            aria-label={tr("场次名称", "Scene name")} aria-invalid={!!rename.error}
            title={rename.error ?? tr("Enter 保存 · Esc 取消", "Enter to save · Esc to cancel")}
            disabled={rename.saving}
            onChange={event => changeRename({ ...rename, name: event.currentTarget.value, error: null })}
            onBlur={() => void commitRename()}
            onKeyDown={event => {
              event.stopPropagation();
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter") { event.preventDefault(); void commitRename(); }
              else if (event.key === "Escape") { event.preventDefault(); changeRename(null); }
            }} />
          {rename.error && <span className="stage-scene-rename-error" role="alert">{rename.error}</span>}
        </div>;
        return (
          <button
            key={sceneId}
            ref={active ? activeRef : undefined}
            className="stage-scene-strip-item"
            type="button"
            aria-pressed={active}
            aria-keyshortcuts={editingDisabled ? undefined : canReorder ? "F2 Alt+ArrowLeft Alt+ArrowRight" : "F2"}
            title={editingDisabled ? name : `${name} · ${tr("双击或 F2 重命名", "Double-click or F2 to rename")}${canReorder ? tr(" · 拖动或 Alt+方向键排序", " · Drag or Alt+Left/Right to reorder") : ""}`}
            draggable={canReorder && !rename?.saving}
            disabled={rename?.saving}
            data-drop={drop?.sceneId === sceneId ? drop.placement : undefined}
            onClick={event => {
              cancelSelection();
              if (active) return;
              // Keep this strip mounted until the second click can request a rename.
              if (event.detail === 0) onSelect(sceneId);
              else selectionTimer.current = setTimeout(() => { selectionTimer.current = null; onSelect(sceneId); }, 250);
            }}
            onDoubleClick={event => { event.preventDefault(); beginRename(sceneId, name); }}
            onKeyDown={(event) => {
              if (event.key === "F2") { event.preventDefault(); event.stopPropagation(); beginRename(sceneId, name); }
              else reorderWithKeyboard(event, sceneId, index);
            }}
            onDragStart={(event) => {
              cancelSelection();
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("application/x-directorx-stage-scene", sceneId);
              draggedScene.current = sceneId;
            }}
            onDragOver={(event) => {
              if (!draggedScene.current || draggedScene.current === sceneId) {
                setDrop(null);
                return;
              }
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              const position = dropPosition(event, sceneId);
              setDrop((previous) =>
                previous?.sceneId === sceneId && previous.placement === position.placement ? previous : position,
              );
            }}
            onDrop={(event) => {
              const sourceId = draggedScene.current;
              if (!sourceId || sourceId === sceneId) return;
              event.preventDefault();
              const { placement } = dropPosition(event, sceneId);
              clearDrag();
              onReorder(sourceId, sceneId, placement);
            }}
            onDragEnd={clearDrag}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}
