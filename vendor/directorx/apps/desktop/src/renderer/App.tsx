import { openStage } from "./previs/actions";
import { subscribeStageView } from "./previs/agent-view";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ReactFlowProvider } from "@xyflow/react";
import { ChevronDown, Clapperboard } from "lucide-react";
import type { CanvasView, ProjectionUpdate } from "@dx/contracts";
import type { ActivityEvent } from "@dx/director";
import { reduceTurn } from "@dx/director/conversation";
import { importGrants, loadConversation, redo, undo } from "./actions";
import { cancelNumericHistoryDraft, getEditorHistory, isEditorHistoryInput } from "./editor-history";
import { dx, type ProjectInfo } from "./bridge";
import { failureText, nodeTitle } from "./format";
import { setLang, t } from "./i18n";
import { useStore, type TurnActivity } from "./store";
import { ApprovalSheet } from "./components/ApprovalSheet";
import { CanvasArea, useCanvasCenter } from "./components/CanvasArea";
import { Timeline } from "./components/Timeline";
import { DirectorBar, DirectorPanel, DirectorWorkspaceRuntime, useRuntime } from "./components/Director";
import { DirectorComposer } from "./components/DirectorAssistant";
import { Drawer, SideGrip } from "./components/Drawer";
import { Home } from "./components/Home";
import { Inspector } from "./components/Inspector";
import { LineEditor } from "./components/LineEditor";
import { Lightbox } from "./components/MediaViewer";
import { Library } from "./components/Library";
import { effectiveTheme, Settings } from "./components/Settings";
import { closeProject, openOther, TitleBar } from "./components/TitleBar";
import { Toasts } from "./components/Toasts";
import { useStageTutorial, type TutorialScope } from "./previs/stage-tutorial";
import { TutorialDirector, TutorialDirectorComposer, TutorialDirectorConversation } from "./previs/TutorialDirector";
import "./previs/stage-director.css";

const StageEditor = lazy(() => import("./previs/StageEditor"));

export function App() {
  useEffect(subscribeStageView, []);
  const ready = useStore((s) => s.app !== null);
  const project = useStore((s) => s.project);
  const hasView = useStore((s) => s.view !== null);
  const theme = useStore((s) => s.theme);
  useStore((s) => s.lang);

  useEffect(() => {
    void boot();
    return subscribe();
  }, []);
  useEffect(() => {
    // A theme changes everywhere at once: hover transitions would otherwise fade some colours and not others.
    const root = document.documentElement;
    root.classList.add("no-motion");
    root.dataset.theme = theme;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("no-motion")));
    return () => cancelAnimationFrame(id);
  }, [theme]);
  if (!ready) return <div className="app" />;
  if (!project || !hasView)
    return (
      <div className="app">
        <Home />
        <Toasts />
      </div>
    );
  return (
    <ReactFlowProvider>
      <Workspace key={project.projectId} />
    </ReactFlowProvider>
  );
}

function Workspace() {
  const panel = useStore((s) => s.panel);
  const libraryOpen = useStore((s) => s.libraryOpen);
  const approval = useStore((s) => s.approval);
  const settingsOpen = useStore((s) => s.settingsOpen);
  const lineEditor = useStore((s) => s.lineEditor);
  const stageFocus = useStore((s) => s.stageFocus);
  // Inside SkillsStudio the Lab's own director chat sits beside the stage; this dock would be a second director.
  const embeddedStage = useStore((s) => s.app?.embedded === true);
  const projectId = useStore((s) => s.view?.projectId);
  const studioStage = useStore(s => s.app?.studio ? s.view?.nodes.find(n => n.type === "scene.program")?.id : undefined);
  useEffect(() => {
    if (studioStage && !stageFocus) openStage(studioStage);
  }, [studioStage, stageFocus]);
  const tutorialScope = stageFocus && projectId ? { projectId, nodeId: stageFocus.nodeId, sceneId: stageFocus.sceneId } : undefined;
  const tutorial = useStageTutorial(tutorialScope);
  // Isolate the first render too, before StageEditor claims this profile's initial tutorial.
  const tutorialActive = !!tutorialScope && (tutorial.isActive || (!studioStage && tutorial.status === "unseen"));
  const [stageDirectorOpen, setStageDirectorOpen] = useState(false);
  const center = useCanvasCenter();

  useEffect(() => { setStageDirectorOpen(false); }, [stageFocus?.nodeId]);
  useEffect(() => {
    if (tutorialActive) setStageDirectorOpen(tutorial.step === "director");
  }, [tutorialActive, tutorial.step, tutorialScope?.nodeId, tutorialScope?.sceneId]);

  useEffect(() => {
    const onImport = async () => {
      const grants = await dx().files.pick("media");
      if (grants.length) await importGrants(grants, center());
    };
    window.addEventListener("dx:import", onImport);
    return () => window.removeEventListener("dx:import", onImport);
  }, [center]);

  return (
    <DirectorWorkspaceRuntime>
    <div className={`app ${stageFocus ? "stage-workspace-app" : ""} ${stageFocus && stageDirectorOpen ? "stage-director-open" : ""}`}>
      <TitleBar tutorialActive={tutorialActive} stageDirector={stageFocus ? { open: stageDirectorOpen, toggle: () => setStageDirectorOpen(value => !value) } : undefined} />
      <div className={`body ${stageFocus ? "stage-workspace-body" : ""} ${stageFocus && stageDirectorOpen ? "stage-director-open" : ""}`}>
        {!stageFocus && <Drawer open={libraryOpen} side="left" width={LIBRARY_W}>
          <Library />
        </Drawer>}
        <div className="col grow" style={{ position: "relative", minWidth: 0 }}>
          <div className="col grow" style={{ minHeight: 0, display: stageFocus ? "none" : "flex" }} aria-hidden={!!stageFocus} inert={!!stageFocus}>
            <CanvasArea />
            <Timeline />
          </div>
          {stageFocus && <Suspense fallback={<div className="stage-loading">Loading 3D / 加载导演台…</div>}><StageEditor key={`${stageFocus.nodeId}:${stageFocus.sceneId}`} onOpenDirector={() => setStageDirectorOpen(true)} onOpenDialogue={() => setStageDirectorOpen(false)} /></Suspense>}
          {!stageFocus && panel !== "director" && <DirectorBar />}
          {stageFocus && !embeddedStage && <StageDirectorOverlay open={stageDirectorOpen} onOpen={() => setStageDirectorOpen(true)} onClose={() => setStageDirectorOpen(false)}
            tutorialScope={tutorialActive ? tutorialScope : undefined} />}
          <Toasts />
        </div>
        {!stageFocus && <RightPanel />}
      </div>
      {lineEditor && <LineEditor />}
      {approval && <ApprovalSheet />}
      <Lightbox />
      {settingsOpen && !tutorialActive && <Settings />}
    </div>
    </DirectorWorkspaceRuntime>
  );
}

// ─── the sidebars ──────────────────────────────────────────────────────────────────────────────────────

const LIBRARY_W = 244;
const INSPECTOR_W = 340;
const DIRECTOR_W = 372;
const SIDE_MIN = 300;
const SIDE_MAX = 720;
/** What the canvas keeps, at least, when the right sidebar is dragged wide or the window is narrow. */
const CANVAS_MIN = 420;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The right sidebar: the inspector or the Director. Each opens at its own width until the person drags the edge;
 * from then on both keep the width they chose (in the app's settings), until a double-click on the edge.
 */
function RightPanel() {
  const panel = useStore((s) => s.panel);
  const selected = useStore((s) => s.selected);
  const chosen = useStore((s) => s.app?.settings.sideWidth ?? null);
  const libraryOpen = useStore((s) => s.libraryOpen && !s.stageFocus);
  const windowWidth = useWindowWidth();
  const [live, setLive] = useState<number | null>(null);
  const shown = panel === "director" ? "director" : panel === "inspector" && selected ? "inspector" : null;
  // Shutting, it keeps the width of what it showed.
  const was = useRef<"director" | "inspector">("inspector");
  if (shown) was.current = shown;
  const max = Math.max(SIDE_MIN, Math.min(SIDE_MAX, windowWidth - (libraryOpen ? LIBRARY_W : 0) - CANVAS_MIN));
  const width = clamp(live ?? chosen ?? (was.current === "director" ? DIRECTOR_W : INSPECTOR_W), SIDE_MIN, max);
  return (
    <Drawer
      open={!!shown}
      side="right"
      width={width}
      resizing={live !== null}
      grip={
        <SideGrip
          width={width}
          min={SIDE_MIN}
          max={max}
          onMove={setLive}
          onEnd={(w, changed) => {
            setLive(null);
            if (changed) void saveSideWidth(w);
          }}
          onReset={() => void saveSideWidth(null)}
        />
      }
    >
      {shown === "director" ? <DirectorPanel /> : shown === "inspector" ? <Inspector id={selected!} /> : null}
    </Drawer>
  );
}

function PropModelingPermission({ disabled }: { disabled: boolean }) {
  const allowPropModeling = useStore(s => s.allowPropModeling);
  const language = useStore(s => s.lang);
  return <label className="stage-director-prop-permission">
    <input type="checkbox" disabled={disabled} checked={allowPropModeling} onChange={event =>
      useStore.getState().set({ allowPropModeling: event.target.checked })} />
    <span>{language === "zh" ? "允许导演在下一条消息中修改任何道具的形状" : "Let the Director reshape any prop in the next message"}</span>
  </label>;
}

/** The stage keeps one composer mounted; the conversation can expand without replacing its draft or runtime. */
function StageDirectorOverlay({ open, onOpen, onClose, tutorialScope }: {
  open: boolean; onOpen(): void; onClose(): void; tutorialScope?: TutorialScope;
}) {
  const chosen = useStore((s) => s.app?.settings.sideWidth ?? null);
  const language = useStore((s) => s.lang);
  const working = useStore((s) => s.turns.some(turn => turn.status === "working"));
  const pendingCount = useStore((s) => s.view?.pendingApprovals.length ?? 0);
  const runtime = useRuntime();
  const dock = useRef<HTMLElement>(null);
  const windowWidth = useWindowWidth();
  const [live, setLive] = useState<number | null>(null);
  const max = Math.max(1, Math.min(SIDE_MAX, windowWidth - 32));
  const min = Math.min(SIDE_MIN, max);
  const width = clamp(live ?? chosen ?? DIRECTOR_W, min, max);
  const title = language === "zh" ? "导演" : "Director";
  const toggleLabel = language === "zh" ? (open ? "收起导演对话" : "展开导演对话") : (open ? "Collapse Director chat" : "Expand Director chat");
  // Both siblings use the measured height: the timeline and expanded chat stay above a growing draft.
  useLayoutEffect(() => {
    const element = dock.current;
    const workspace = element?.parentElement;
    if (!element || !workspace) return;
    const property = "--stage-director-dock-height";
    const previous = workspace.style.getPropertyValue(property);
    const priority = workspace.style.getPropertyPriority(property);
    const measure = () => workspace.style.setProperty(property, `${Math.ceil(element.getBoundingClientRect().height)}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (previous) workspace.style.setProperty(property, previous, priority);
      else workspace.style.removeProperty(property);
    };
  }, [!!tutorialScope]);
  const content = <>
    <section ref={dock} className="stage-director-dock" data-testid="stage-director-dock" aria-label={title}>
      <button className="stage-director-dock-header" type="button" data-testid="stage-director-toggle"
        aria-label={toggleLabel} title={toggleLabel} aria-expanded={open} aria-controls="stage-director-chat" onClick={open ? onClose : onOpen}>
        <Clapperboard size={14} /><span>{title}</span>
        {runtime && <small className="stage-director-runtime">{runtime.label}</small>}
        <small className="stage-director-status" role="status">
          {!tutorialScope && (pendingCount > 0 ? (language === "zh" ? `${pendingCount} 项待确认` : `${pendingCount} awaiting review`) : working ? t("dir.working") : "")}
        </small>
        <ChevronDown className="stage-director-dock-chevron" size={14} />
      </button>
      {!tutorialScope && <PropModelingPermission disabled={working} />}
      {tutorialScope ? <TutorialDirectorComposer /> : <DirectorComposer maxRows={3} />}
    </section>
    <section id="stage-director-chat" className={`stage-director-overlay ${live !== null ? "resizing" : ""}`} data-testid="stage-director-overlay"
      aria-label={language === "zh" ? "导演对话" : "Director chat"} hidden={!open} inert={!open} style={{ width }}>
      {tutorialScope ? <TutorialDirectorConversation onClose={onClose} /> : <DirectorPanel onClose={onClose} hideComposer />}
      {open && <SideGrip width={width} min={min} max={max} onMove={setLive}
        onEnd={(next, changed) => { setLive(null); if (changed) void saveSideWidth(next); }} onReset={() => void saveSideWidth(null)} />}
    </section>
  </>;
  return tutorialScope ? <TutorialDirector key={`${tutorialScope.projectId}:${tutorialScope.nodeId}:${tutorialScope.sceneId}`}
    scope={tutorialScope}>{content}</TutorialDirector> : content;
}

function useWindowWidth(): number {
  const [w, setW] = useState(window.innerWidth);
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return w;
}

/** The right sidebar's width into the settings (null: each panel's own), at once in the store so it doesn't spring back. */
async function saveSideWidth(w: number | null) {
  const app = useStore.getState().app;
  if (!app) return;
  useStore.getState().set({ app: { ...app, settings: { ...app.settings, sideWidth: w } } });
  const settings = await dx().settings.set({ sideWidth: w });
  // Steps pressed quickly: a reply for an earlier width doesn't undo a later one.
  const now = useStore.getState().app;
  if (now && now.settings.sideWidth === w) useStore.getState().set({ app: { ...now, settings } });
}

// ─── wiring the bridge into the store ──────────────────────────────────────────────────────────────────

async function boot() {
  const s = useStore.getState();
  const app = await dx().state();
  setLang(app.settings.language);
  s.set({ app, lang: app.settings.language, theme: effectiveTheme(app.settings.theme) });
  if (app.project && !useStore.getState().view) {
    const view = (await dx().core.read({ kind: "canvas.view" })) as CanvasView;
    useStore.getState().set({ project: app.project, view });
    await loadConversation();
  }
  useStore.getState().set({ runtimes: await dx().director.runtimes() });
}

function subscribe(): () => void {
  const offs = [
    dx().core.onUpdate((u) => {
      const up = u as ProjectionUpdate;
      const s = useStore.getState();
      if (!s.project || up.projectId !== s.project.projectId) return;
      announceRuns(s.view, up.view);
      s.set({ view: up.view });
    }),
    dx().project.onOpened((p) => {
      const r = p as { project: ProjectInfo; view: CanvasView };
      useStore.getState().set({ project: r.project, view: r.view, selected: null, stageFocus: null, panel: null, turns: [], historyOpen: false });
      void dx().state().then((app) => useStore.getState().set({ app }));
      // The Director conversation this project was left in, and its history.
      void loadConversation();
    }),
    dx().director.onTurn((e) => {
      const { conversationId, messageGraph, ...x } = e as { turnId: string; intent: string; runtime: string; version: string | null; startedAt: string; checkpointId: string | null; conversationId: string | null; messageGraph?: import("@dx/director/conversation").ConversationMessageGraph | null; origin?: import("@dx/director/conversation").TurnOrigin };
      const turn: TurnActivity = { ...x, model: null, status: "working", steps: [], texts: [], result: null, costUsd: null, error: null };
      const s = useStore.getState();
      // A first turn names its conversation after the request.
      const conversation = s.conversation && s.conversation.id === conversationId
        ? { ...s.conversation, ...(!s.turns.length ? { title: x.intent.trim().split("\n")[0]!.slice(0, 48) } : {}), ...(messageGraph ? { messageGraph } : {}) }
        : s.conversation;
      s.set({ turns: [...s.turns, turn], conversation, historyOpen: false });
    }),
    dx().director.onActivity((e) => applyActivity(e as ActivityEvent)),
    dx().onMenu((ch) => void onMenu(String(ch))),
  ];
  const mq = window.matchMedia("(prefers-color-scheme: light)");
  const onScheme = () => {
    const pref = useStore.getState().app?.settings.theme;
    if (pref === "system") useStore.getState().set({ theme: effectiveTheme("system") });
  };
  mq.addEventListener("change", onScheme);
  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented || e.isComposing || (!e.metaKey && !(e.ctrlKey && (getEditorHistory() || isEditorHistoryInput(document.activeElement))))) return;
    if (e.metaKey && e.key === "k") {
      e.preventDefault();
      document.querySelector<HTMLTextAreaElement>("#director-input")?.focus();
    }
    // The Edit menu sends undo and redo too; whichever arrives first wins (see onMenu).
    if (e.key.toLowerCase() === "z" && (!typing() || isEditorHistoryInput(document.activeElement))) {
      e.preventDefault();
      void onMenu(e.shiftKey ? "edit:redo" : "edit:undo", "keyboard");
    }
  };
  window.addEventListener("keydown", onKey);
  return () => {
    offs.forEach((off) => off());
    mq.removeEventListener("change", onScheme);
    window.removeEventListener("keydown", onKey);
  };
}

const typing = () => {
  const el = document.activeElement as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
};

let lastEdit = { ch: "", at: 0, source: "menu" as "menu" | "keyboard" };

async function onMenu(ch: string, source: "menu" | "keyboard" = "menu") {
  const s = useStore.getState();
  if (ch === "edit:undo" || ch === "edit:redo") {
    const now = performance.now();
    if (lastEdit.ch === ch && lastEdit.source !== source && now - lastEdit.at < 250) return;
    lastEdit = { ch, at: now, source };
  }
  switch (ch) {
    case "edit:undo":
      if (!s.approval && getEditorHistory() && (!typing() || isEditorHistoryInput(document.activeElement))) await getEditorHistory()!.run("undo");
      else if (!s.approval && s.view && isEditorHistoryInput(document.activeElement)) { if (!cancelNumericHistoryDraft("undo")) await undo(); }
      else if (typing()) document.execCommand("undo");
      else if (s.view && !s.approval) await undo();
      return;
    case "edit:redo":
      if (!s.approval && getEditorHistory() && (!typing() || isEditorHistoryInput(document.activeElement))) await getEditorHistory()!.run("redo");
      else if (!s.approval && s.view && isEditorHistoryInput(document.activeElement)) { if (!cancelNumericHistoryDraft("redo")) await redo(); }
      else if (typing()) document.execCommand("redo");
      else if (s.view && !s.approval) await redo();
      return;
    case "project:new":
      if (s.project) await closeProject();
      setTimeout(() => document.querySelector<HTMLInputElement>(".home-card input")?.focus(), 50);
      return;
    case "project:open":
      await openOther();
      return;
    case "project:close":
      if (s.project) await closeProject();
      return;
    case "files:import":
      if (s.view) window.dispatchEvent(new Event("dx:import"));
      return;
    case "settings":
      s.set({ settingsOpen: true });
      return;
  }
}

function applyActivity(e: ActivityEvent) {
  const s = useStore.getState();
  // The same reducer main uses to keep the turn in the project's conversation.
  s.set({ turns: s.turns.map((turn) => reduceTurn(turn, e)) });
  if (e.kind === "done" && s.panel !== "director") {
    const pending = s.view?.pendingApprovals.length ?? 0;
    s.toast({ tone: "agent", title: e.result ? e.result.split("\n")[0]!.slice(0, 120) : t("dir.done"), sub: pending ? t("dir.wantsToRun") : undefined });
  }
}

/** A toast when a run finishes or fails (the node itself already shows it). */
function announceRuns(prev: CanvasView | null, next: CanvasView) {
  if (!prev) return;
  const before = new Map(prev.runs.map((r) => [r.id, r.state]));
  const s = useStore.getState();
  for (const r of next.runs) {
    const was = before.get(r.id);
    if (!was || was === r.state) continue;
    const job = r.jobs.at(-1);
    const node = next.nodes.find((n) => n.id === job?.nodeId);
    const name = node ? nodeTitle(node) : "";
    if (r.state === "succeeded") s.toast({ tone: "ok", title: t("toast.done", { node: name }) });
    if (r.state === "failed") s.toast({ tone: "bad", title: t("toast.failed", { node: name }), sub: job?.failure ? failureText(job.failure) : undefined });
  }
}
