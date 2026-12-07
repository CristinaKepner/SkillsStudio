import * as Menu from "@radix-ui/react-dropdown-menu";
import { useSyncExternalStore } from "react";
import { ChevronDown, Clapperboard, Globe2, PanelLeft, Redo2, Settings as Gear, Undo2, Wallet } from "lucide-react";
import { loadConversation, redo, undo } from "../actions";
import { dx } from "../bridge";
import { getEditorHistory, isEditorHistoryInput, subscribeEditorHistory } from "../editor-history";
import { yuan } from "../format";
import { t } from "../i18n";
import { useStore } from "../store";
import { RUNTIME_LABEL, useRuntime } from "./Director";
import { RuntimeLogo } from "./RuntimeLogo";
import { useStageTutorial } from "../previs/stage-tutorial";
import "./titlebar-stage.css";

/** The canvas keeps its 48 px header; stage controls float independently over the viewport. */
export function TitleBar({ stageDirector }: { stageDirector?: { open: boolean; toggle(): void } } = {}) {
  const view = useStore((s) => s.view);
  const project = useStore((s) => s.project);
  const panel = useStore((s) => s.panel);
  const libraryOpen = useStore((s) => s.libraryOpen);
  const inStage = useStore((s) => s.stageFocus !== null);
  const stageFocus = useStore((s) => s.stageFocus);
  const platform = useStore((s) => s.app?.platform);
  const working = useStore((s) => s.turns.some((x) => x.status === "working"));
  const set = useStore((s) => s.set);
  const runtime = useRuntime();
  const editorHistory = useSyncExternalStore(subscribeEditorHistory, getEditorHistory);
  const tutorial = useStageTutorial(view && stageFocus ? { projectId: view.projectId, nodeId: stageFocus.nodeId, sceneId: stageFocus.sceneId } : undefined);
  if (!view) return null;
  const b = view.budget;
  const directorTitle = `${t("title.director")} · ${runtime ? RUNTIME_LABEL[runtime.id] : t("set.notFound")}${working ? ` · ${t("dir.working")}` : ""}`;
  const projectTitle = view.title || project?.title || "";
  const undoShortcut = inStage && platform !== "darwin" ? "Ctrl+Z" : "⌘Z";
  const redoShortcut = inStage && platform !== "darwin" ? "Ctrl+Shift+Z" : "⇧⌘Z";
  if (inStage && (tutorial.isActive || tutorial.status === "unseen")) return <div className="titlebar titlebar-stage" data-platform={platform} data-testid="tutorial-titlebar">
    <div className="titlebar-project-tools"><div className="tutorial-project-name" title={projectTitle}><Globe2 size={20} /><span>{projectTitle}</span></div></div>
    <span className="spacer" />
    <div className="titlebar-session-tools"><button className="pill" title={t("title.director")} aria-label={t("title.director")}
      aria-expanded={stageDirector?.open ?? false} onClick={stageDirector?.toggle}><Clapperboard aria-hidden="true" /></button></div>
  </div>;
  return (
    <div className={`titlebar${inStage ? " titlebar-stage" : ""}`} data-platform={platform}>
      <div className="titlebar-project-tools">
      {!inStage && <span className="mark">D</span>}
      <Menu.Root>
        <Menu.Trigger asChild>
          <button className="project-name" title={projectTitle} aria-label={projectTitle}>
            {inStage && <Globe2 size={20} aria-hidden="true" />}
            <span className="project-name-label">{projectTitle}</span>
            <ChevronDown size={13} className="muted" />
          </button>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Content className="menu" align="start" sideOffset={6}>
            <Menu.Item className="menu-item" onSelect={() => void dx().project.reveal()}>
              {t("title.reveal")}
            </Menu.Item>
            <Menu.Item className="menu-item" onSelect={() => void openOther()}>
              {t("home.open")}
            </Menu.Item>
            <Menu.Separator className="menu-sep" />
            <Menu.Item className="menu-item" onSelect={() => void closeProject()}>
              {t("title.close")}
            </Menu.Item>
          </Menu.Content>
        </Menu.Portal>
      </Menu.Root>
      {!inStage && <button className={`ib ${libraryOpen ? "on" : ""}`} data-testid="library-toggle" title={t("title.library")} onClick={() => set({ libraryOpen: !libraryOpen })}>
        <PanelLeft />
      </button>}
      <span className="vdiv" />
      <button className="ib" title={`${t("title.undo")} ${undoShortcut}`} aria-label={t("title.undo")}
        disabled={editorHistory ? !editorHistory.canUndo : !view.history.undoTo}
        onPointerDown={event => { if (editorHistory && isEditorHistoryInput(document.activeElement)) event.preventDefault(); }}
        onClick={() => void (editorHistory ? editorHistory.run("undo") : undo())}>
        <Undo2 />
      </button>
      <button className="ib" title={`${t("title.redo")} ${redoShortcut}`} aria-label={t("title.redo")}
        disabled={editorHistory ? !editorHistory.canRedo : !view.history.redoTo}
        onPointerDown={event => { if (editorHistory && isEditorHistoryInput(document.activeElement)) event.preventDefault(); }}
        onClick={() => void (editorHistory ? editorHistory.run("redo") : redo())}>
        <Redo2 />
      </button>
      </div>
      <span className="spacer" />
      <div className="titlebar-session-tools">
      <button className={`pill ${working ? "busy" : ""} ${(stageDirector?.open ?? panel === "director") ? "on" : ""}`}
        title={directorTitle} aria-label={directorTitle}
        aria-expanded={stageDirector?.open ?? panel === "director"}
        onClick={stageDirector?.toggle ?? (() => set({ panel: panel === "director" ? null : "director" }))}>
        {inStage ? <Clapperboard aria-hidden="true" /> : <>
        <span className="agent-mark">
          <RuntimeLogo id={runtime?.id ?? ""} />
          {!runtime && <Clapperboard />}
        </span>
        <span style={{ fontWeight: 500 }}>{t("title.director")}</span>
        {working ? (
          <span className="label" style={{ color: "var(--agent)" }}>
            {t("dir.working")}
          </span>
        ) : (
          <span className="label">{runtime ? RUNTIME_LABEL[runtime.id] : t("set.notFound")}</span>
        )}
        </>}
        {view.pendingApprovals.length > 0 && <span className="pill-count">{view.pendingApprovals.length}</span>}
      </button>
      <button className="pill" title={t("title.spend", { spent: yuan(b.spent), cap: yuan(b.cap) })} aria-label={t("title.spend", { spent: yuan(b.spent), cap: yuan(b.cap) })} onClick={() => set({ settingsOpen: true })}>
        {inStage ? <Wallet aria-hidden="true" /> : <span className="mono" style={{ fontSize: 11.5 }}>
          {yuan(b.spent)} <span className="muted">/ {yuan(b.cap, 0)}</span>
        </span>}
      </button>
      <button className="ib" title={t("title.settings")} aria-label={t("title.settings")} onClick={() => set({ settingsOpen: true })}>
        <Gear />
      </button>
      </div>
    </div>
  );
}

export async function closeProject() {
  await dx().project.close();
  useStore.getState().set({ project: null, view: null, selected: null, stageFocus: null, panel: null, approval: null, turns: [], conversation: null, history: [], historyOpen: false, app: await dx().state() });
}

export async function openOther(dir?: string) {
  // A project that can't be opened leaves the open one as it was, and says why.
  const r = await dx()
    .project.open(dir)
    .catch((err: unknown) => {
      useStore.getState().toast({ tone: "bad", title: t("project.openFailed"), sub: String((err as Error)?.message ?? err).slice(0, 200) });
      return null;
    });
  if (!r) return;
  useStore.getState().set({ project: r.project, view: r.view, selected: null, stageFocus: null, panel: null, approval: null, turns: [], historyOpen: false, app: await dx().state() });
  await loadConversation();
}
