import { useStore } from "../store";
import { getStageTutorial, sameTutorialScope, subscribeStageTutorial, type TutorialScope } from "./stage-tutorial";

export interface TutorialDemoContext {
  scope: TutorialScope;
  signal: AbortSignal;
  /** Check immediately before each scene write, including after awaiting a prior write. */
  isCurrent(): boolean;
}
type TutorialDemoCreator = (context: TutorialDemoContext) => Promise<boolean>;
interface Registration { scope: TutorialScope; create: TutorialDemoCreator; pending: AbortController | null }
let registration: Registration | null = null;

/** Registers only the currently mounted stage; the simulated chat has no model or core-write adapter. */
export function registerTutorialDemo(scope: TutorialScope, create: TutorialDemoCreator): () => void {
  registration?.pending?.abort();
  const entry: Registration = { scope: { ...scope }, create, pending: null };
  registration = entry;
  return () => {
    entry.pending?.abort();
    if (registration === entry) registration = null;
  };
}

export async function requestTutorialDemo(scope: TutorialScope, signal: AbortSignal): Promise<boolean> {
  const entry = registration;
  if (!entry || !sameTutorialScope(entry.scope, scope) || entry.pending || signal.aborted) return false;
  const controller = new AbortController();
  const isCurrent = () => {
    const tutorial = getStageTutorial(scope), app = useStore.getState();
    return !controller.signal.aborted && !signal.aborted && registration === entry
      && tutorial.isActive && tutorial.step === "director" && sameTutorialScope(tutorial.scope, scope)
      && app.view?.projectId === scope.projectId && app.stageFocus?.nodeId === scope.nodeId && app.stageFocus.sceneId === scope.sceneId;
  };
  if (!isCurrent()) return false;
  entry.pending = controller;
  const abort = () => controller.abort();
  const check = () => { if (!isCurrent()) abort(); };
  signal.addEventListener("abort", abort, { once: true });
  const offTutorial = subscribeStageTutorial(check), offApp = useStore.subscribe(check);
  try {
    if (!isCurrent()) return false;
    // A successful creator may atomically mark ready and move to a new dedicated tutorial scene.
    // Scope cleanup then aborts this registration, but must not erase its already-completed result.
    return await entry.create({ scope: { ...scope }, signal: controller.signal, isCurrent });
  } finally {
    signal.removeEventListener("abort", abort); offTutorial(); offApp();
    if (entry.pending === controller) entry.pending = null;
  }
}
