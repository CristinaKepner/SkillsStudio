import type { CodexModelCatalog } from "@dx/director";
import { create } from "zustand";
import type { CanvasView, Failure, PendingApproval, PlanView, Quote } from "@dx/contracts";
import type { ConversationMessageGraph, ConversationSummary, TurnRecord } from "@dx/director/conversation";
import type { AppState, ProjectInfo, RuntimeInfo } from "./bridge";
import type { Lang } from "./i18n";

/** A Director turn as the panel shows it: the same record the project keeps (director/conversation.ts). */
export type TurnActivity = TurnRecord;

export interface ApprovalDraft {
  nodeId: string;
  plan: PlanView;
  quote: Quote | null;
  pending: PendingApproval | null;
  busy: boolean;
  failure: Failure | null;
}

/** One picture of a set opened larger: its file, what it is (Front, Take #2), and a note (In use). */
export interface LightboxItem {
  hash: string;
  label: string;
  note?: string;
}

export interface Toast {
  id: string;
  tone: "agent" | "ok" | "bad" | "info";
  title: string;
  sub?: string;
}

interface Store {
  app: AppState | null;
  project: ProjectInfo | null;
  view: CanvasView | null;
  lang: Lang;
  theme: "dark" | "light";
  selected: string | null;
  /** Ephemeral director edit scope; captured by value at conversation submission. */
  stageFocus: { nodeId: string; sceneId: string; regionId: string | null; objectIds: string[]; referenceCompare?: boolean; take?: { timeUs: number; cameraId?: string; shotId?: string } } | null;
  /** Allow the next stage message to reshape props in this scene. */
  allowPropModeling: boolean;
  panel: "inspector" | "director" | null;
  libraryOpen: boolean;
  /** The timeline strip under the canvas, opened by its button even before anything is on it (r42). */
  timelineOpen: boolean;
  /** Pieces dragged on the timeline snap to the edges of others (r44); ⌘ or ⌥ held places them freely either way. */
  timelineSnap: boolean;
  /** A node dragged down over a timeline track: the track under the pointer, lit up as the place it would land. */
  dropTrack: string | null;
  /** Bumped when a change to the canvas was refused, so what React Flow moved locally is drawn as the core has it. */
  canvasRedraw: number;
  /** The inspector's further settings, open or folded: kept while moving from node to node. */
  moreOpen: boolean;
  settingsOpen: boolean;
  /** The line editor, open on a Line node or a voice-over's or dialogue's own words; `at` puts the caret there. */
  lineEditor: { nodeId: string; at?: number } | null;
  /**
   * A picture or clip open larger over the app: a click on a picture in a node or the inspector, a viewer's expand,
   * the cut. A `set` (a three-view's views, a node's takes) is stepped through; `at` is the one shown, `hash` its file.
   */
  lightbox: { hash: string; kind: "image" | "video"; title: string; set?: LightboxItem[]; at?: number } | null;
  approval: ApprovalDraft | null;
  runtimes: RuntimeInfo[];
  codexCatalog: CodexModelCatalog | null;
  codexCatalogState: "idle" | "loading" | "ready" | "failed";
  codexSelectionSaving: boolean;
  /** The Director conversation in the panel: its turns, and the rest of the project's conversations. */
  conversation: { id: string; title: string; createdAt: string; updatedAt: string; messageGraph?: ConversationMessageGraph } | null;
  turns: TurnActivity[];
  history: ConversationSummary[];
  historyOpen: boolean;
  referenceReview: { turnId: string; open(): void } | null;
  toasts: Toast[];
  set(p: Partial<Store>): void;
  toast(t: Omit<Toast, "id">): void;
  dismiss(id: string): void;
}

export const useStore = create<Store>((set, get) => ({
  app: null,
  project: null,
  view: null,
  lang: "zh",
  theme: "dark",
  selected: null,
  stageFocus: null,
  allowPropModeling: false,
  panel: null,
  libraryOpen: false,
  timelineOpen: false,
  timelineSnap: true,
  dropTrack: null,
  canvasRedraw: 0,
  moreOpen: false,
  settingsOpen: false,
  lineEditor: null,
  lightbox: null,
  approval: null,
  runtimes: [],
  codexCatalog: null,
  codexCatalogState: "idle",
  codexSelectionSaving: false,
  conversation: null,
  turns: [],
  history: [],
  historyOpen: false,
  referenceReview: null,
  toasts: [],
  set: (patch) => set(state => {
    if (state.allowPropModeling) {
      const nextFocus = patch.stageFocus === undefined ? state.stageFocus : patch.stageFocus;
      const nextView = patch.view === undefined ? state.view : patch.view;
      if (nextView?.projectId !== state.view?.projectId || nextView?.branchId !== state.view?.branchId
        || nextFocus?.nodeId !== state.stageFocus?.nodeId || nextFocus?.sceneId !== state.stageFocus?.sceneId
        || (patch.conversation !== undefined && patch.conversation?.id !== state.conversation?.id)) {
        return { ...patch, allowPropModeling: false };
      }
    }
    return patch;
  }),
  toast: (t) => {
    const id = Math.random().toString(36).slice(2);
    set({ toasts: [...get().toasts.slice(-3), { ...t, id }] });
    setTimeout(() => get().dismiss(id), t.tone === "bad" ? 9000 : 5000);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((x) => x.id !== id) }),
}));
