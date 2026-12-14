import { dx } from "./bridge";
import { t } from "./i18n";
import { useStore } from "./store";

export async function loadCodexModels(refresh = false) {
  const { codexCatalogState, set } = useStore.getState();
  if (codexCatalogState === "loading" || (!refresh && codexCatalogState !== "idle")) return;
  set({ codexCatalogState: "loading" });
  try {
    const codexCatalog = await dx().director.codexModels(refresh);
    set({ codexCatalog, codexCatalogState: "ready" });
  } catch {
    set({ codexCatalogState: "failed" });
  }
}

let pendingSelection: Promise<boolean> | undefined;

/** Submitting a turn immediately after changing a select uses the newly persisted pair. */
export function savingCodexSelection() {
  return pendingSelection;
}

export function chooseCodexModel(codexModel: string | null, codexReasoningEffort: string | null) {
  if (pendingSelection) return pendingSelection;
  const { set, toast } = useStore.getState();
  set({ codexSelectionSaving: true });
  pendingSelection = dx().settings.set({ codexModel, codexReasoningEffort }).then(settings => {
    const app = useStore.getState().app;
    if (app) set({ app: { ...app, settings } });
    return true;
  }).catch((error: unknown) => {
    toast({ tone: "bad", title: t("dir.modelSaveError"), sub: String(error) });
    return false;
  }).finally(() => {
    pendingSelection = undefined;
    set({ codexSelectionSaving: false });
  });
  return pendingSelection;
}
