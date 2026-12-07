import { useSyncExternalStore } from "react";

export const STAGE_TUTORIAL_STORAGE_KEY = "mosscreate.stage-tutorial.v1";
export const TUTORIAL_STEPS = ["director", "navigation", "path", "motion", "choreography", "camera", "preview", "complete"] as const;
export type TutorialStep = typeof TUTORIAL_STEPS[number];
export type TutorialFeature = "director" | "navigation" | "path" | "motion" | "choreography" | "camera" | "preview" | "export" | "settings" | "scene-management";
export interface TutorialScope { projectId: string; nodeId: string; sceneId: string }
export type TutorialMilestone = "demo-created" | "navigation-look" | "navigation-move" | "navigation-pan" |
  "path-point" | "path-stroke" | "path-time" | "motion-drop" | "choreography-open" | "camera-enter" | "camera-key" | "preview-open";
export type TutorialDemoStatus = "idle" | "creating" | "ready" | "error";
export interface StageTutorialState {
  status: "unseen" | "active" | "completed" | "skipped";
  isActive: boolean;
  scope: TutorialScope | null;
  practiceSceneId?: string;
  step: TutorialStep;
  milestones: readonly TutorialMilestone[];
  demo: { status: TutorialDemoStatus; error?: string };
}
export const TUTORIAL_REQUIREMENTS: Readonly<Record<TutorialStep, readonly TutorialMilestone[]>> = {
  director: ["demo-created"], navigation: ["navigation-look", "navigation-move", "navigation-pan"],
  path: ["path-point", "path-stroke", "path-time"], motion: ["motion-drop"], choreography: ["choreography-open"],
  camera: ["camera-enter", "camera-key"], preview: ["preview-open"], complete: [],
};
const FEATURE_STEP: Record<TutorialFeature, TutorialStep> = {
  director: "director", navigation: "navigation", path: "path", motion: "motion", choreography: "choreography",
  camera: "camera", preview: "preview", export: "preview", settings: "complete", "scene-management": "complete",
};
const validScope = (scope: unknown): scope is TutorialScope => !!scope && typeof scope === "object" &&
  ["projectId", "nodeId", "sceneId"].every(key => typeof (scope as Record<string, unknown>)[key] === "string" && !!(scope as Record<string, string>)[key]?.trim());
export const sameTutorialScope = (a: TutorialScope | null | undefined, b: TutorialScope | null | undefined) =>
  !!a && !!b && a.projectId === b.projectId && a.nodeId === b.nodeId && a.sceneId === b.sceneId;
export function tutorialFeatureAllowed(step: TutorialStep | null | undefined, feature: TutorialFeature): boolean {
  return step == null || TUTORIAL_STEPS.indexOf(step) >= TUTORIAL_STEPS.indexOf(FEATURE_STEP[feature]);
}
export function tutorialStepComplete(state: StageTutorialState): boolean {
  return state.isActive && (state.step !== "director" || state.demo.status === "ready") &&
    TUTORIAL_REQUIREMENTS[state.step].every(milestone => state.milestones.includes(milestone));
}
const initial = (): StageTutorialState => ({ status: "unseen", isActive: false, scope: null, step: "director", milestones: [], demo: { status: "idle" } });
type StorageLike = Pick<Storage, "getItem" | "setItem">;

/** A profile-level claim prevents repeated automatic starts; active progress can resume in its own scene. */
export function createStageTutorialStore(storage: StorageLike | null) {
  let state = initial();
  try {
    const raw = storage?.getItem(STAGE_TUTORIAL_STORAGE_KEY);
    const saved = raw ? JSON.parse(raw) as Record<string, unknown> : null;
    if (saved?.version === 1) {
      if (saved.status === "completed" || saved.status === "skipped") state = { ...state, status: saved.status, step: "complete" };
      else if (saved.status === "active" && validScope(saved.scope) && TUTORIAL_STEPS.includes(saved.step as TutorialStep)) {
        const milestones = Array.isArray(saved.milestones) ? saved.milestones.filter((item): item is TutorialMilestone =>
          typeof item === "string" && Object.values(TUTORIAL_REQUIREMENTS).some(list => (list as readonly string[]).includes(item))) : [];
        const ready = milestones.includes("demo-created");
        state = { status: "active", isActive: true, scope: { ...saved.scope }, step: ready ? saved.step as TutorialStep : "director",
          milestones, demo: { status: ready ? "ready" : "idle" },
          ...(typeof saved.practiceSceneId === "string" ? { practiceSceneId: saved.practiceSceneId } : {}) };
      }
    }
  } catch { /* Unavailable profile storage must not prevent opening the editor. */ }
  let outsideScope = { ...state, isActive: false };
  const listeners = new Set<() => void>();
  const publish = (next: StageTutorialState) => {
    state = next; outsideScope = { ...state, isActive: false };
    try { storage?.setItem(STAGE_TUTORIAL_STORAGE_KEY, JSON.stringify({ version: 1, ...state })); } catch { /* Session state still works. */ }
    for (const listener of listeners) listener();
  };
  const matches = (scope?: TutorialScope) => !scope || sameTutorialScope(state.scope, scope);
  const active = (scope?: TutorialScope) => state.isActive && matches(scope);
  const start = (scope: TutorialScope) => {
    if (!validScope(scope)) return false;
    publish({ ...initial(), status: "active", isActive: true, scope: { ...scope } }); return true;
  };
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    get(scope?: TutorialScope): StageTutorialState { return scope && !matches(scope) ? outsideScope : state; },
    shouldEnter(scope?: TutorialScope) { return (!scope || validScope(scope)) && (state.status === "unseen" || active(scope)); },
    enter(scope: TutorialScope) { return state.status === "unseen" ? start(scope) : active(scope); },
    setScope(scope: TutorialScope) { if (!state.isActive || !validScope(scope)) return false; publish({ ...state, scope: { ...scope } }); return true; },
    setPracticeScene(sceneId: string | undefined, scope?: TutorialScope) {
      if (!active(scope)) return false;
      publish({ ...state, practiceSceneId: sceneId }); return true;
    },
    report(milestone: TutorialMilestone, scope?: TutorialScope) {
      if (!active(scope) || state.milestones.includes(milestone)) return false;
      const requiredAt = TUTORIAL_STEPS.find(step => TUTORIAL_REQUIREMENTS[step].includes(milestone));
      if (!requiredAt || TUTORIAL_STEPS.indexOf(requiredAt) > TUTORIAL_STEPS.indexOf(state.step)) return false;
      publish({ ...state, milestones: [...state.milestones, milestone],
        ...(milestone === "demo-created" ? { demo: { status: "ready" as const } } : {}) }); return true;
    },
    setDemo(status: TutorialDemoStatus, error?: string, scope?: TutorialScope) {
      if (!active(scope) || state.step !== "director") return false;
      if (status === "ready") return this.report("demo-created", scope);
      if (state.demo.status === "ready") return false;
      publish({ ...state, demo: { status, ...(error ? { error } : {}) } }); return true;
    },
    advance() {
      if (!tutorialStepComplete(state) || state.step === "complete") return false;
      publish({ ...state, step: TUTORIAL_STEPS[TUTORIAL_STEPS.indexOf(state.step) + 1]! }); return true;
    },
    back() {
      if (!state.isActive || state.step === "director") return false;
      publish({ ...state, step: TUTORIAL_STEPS[TUTORIAL_STEPS.indexOf(state.step) - 1]! }); return true;
    },
    skipStep() {
      if (!state.isActive || state.step === "director" || state.step === "complete") return false;
      publish({ ...state, step: TUTORIAL_STEPS[TUTORIAL_STEPS.indexOf(state.step) + 1]! }); return true;
    },
    skip() {
      if (!state.isActive) return false;
      publish({ ...state, status: "skipped", isActive: false, step: "complete" }); return true;
    },
    finish() {
      if (!state.isActive || state.step !== "complete") return false;
      publish({ ...state, status: "completed", isActive: false }); return true;
    },
  };
}

let storage: StorageLike | null = null;
try { if (typeof window !== "undefined") storage = window.localStorage; } catch { /* Restricted profile. */ }
const store = createStageTutorialStore(storage);
export const subscribeStageTutorial = store.subscribe;
export const getStageTutorial = store.get;
export const shouldEnterTutorial = store.shouldEnter;
export const enterTutorial = store.enter;
export const setTutorialScope = store.setScope;
export const setTutorialPracticeScene = store.setPracticeScene;
export const reportTutorialMilestone = store.report;
export const setTutorialDemo = store.setDemo.bind(store);
export const advanceTutorial = store.advance;
export const backTutorial = store.back;
export const skipTutorialStep = store.skipStep;
export const skipTutorial = store.skip;
export const finishTutorial = store.finish;
export function useStageTutorial(scope?: TutorialScope): StageTutorialState {
  return useSyncExternalStore(store.subscribe, () => store.get(scope), () => store.get(scope));
}
