import { useEffect } from "react";
import { RefreshCw } from "lucide-react";
import { chooseCodexModel, loadCodexModels } from "../codex-selection";
import { t } from "../i18n";
import { useStore } from "../store";

export function CodexModelPicker({ disabled = false }: { disabled?: boolean }) {
  const settings = useStore(s => s.app?.settings);
  const catalog = useStore(s => s.codexCatalog);
  const status = useStore(s => s.codexCatalogState);
  const saving = useStore(s => s.codexSelectionSaving);
  useEffect(() => { void loadCodexModels(); }, []);

  const models = catalog?.models ?? [];
  const model = settings?.codexModel ?? "";
  const effort = settings?.codexReasoningEffort ?? "";
  const selected = models.find(choice => choice.id === (model || catalog?.defaultModel));
  const efforts = selected?.reasoningEfforts ?? [];
  const loading = status === "idle" || status === "loading";
  const locked = disabled || saving || loading || !settings || !models.length;
  const automatic = t("dir.modelAuto");
  const statusText = loading ? t("dir.modelsLoading") : status === "failed" ? t("dir.modelsReadError")
    : !models.length ? t("dir.modelsEmpty") : catalog?.source === "bundled" ? t("dir.modelsBundled")
    : catalog?.source === "cache" ? t("dir.modelsCached") : "";
  function changeModel(id: string) {
    const next = models.find(choice => choice.id === (id || catalog?.defaultModel));
    void chooseCodexModel(id || null, effort && next?.reasoningEfforts.includes(effort) ? effort : null);
  }
  return (
    <div className="codex-model-picker" data-testid="codex-model-picker">
      <label>
        <span>{t("dir.openAIModel")}</span>
        <select data-testid="codex-model" disabled={locked} value={model} onChange={event => changeModel(event.target.value)}>
          <option value="">{catalog?.defaultModel ? `${automatic} · ${catalog.defaultModel}` : automatic}</option>
          {model && !selected && <option value={model} disabled>{model}{status === "ready" && ` · ${t("dir.modelUnavailable")}`}</option>}
          {models.map(choice => <option key={choice.id} value={choice.id} title={choice.name}>{choice.id}</option>)}
        </select>
      </label>
      <label>
        <span>{t("dir.reasoningEffort")}</span>
        <select data-testid="codex-effort" disabled={locked || !efforts.length} value={effort}
          onChange={event => void chooseCodexModel(model || null, event.target.value || null)}>
          <option value="">{automatic}</option>
          {effort && !efforts.includes(effort) && <option value={effort} disabled>{effort}{status === "ready" && ` · ${t("dir.modelUnavailable")}`}</option>}
          {efforts.map(level => <option key={level} value={level}>{level}</option>)}
        </select>
      </label>
      <button type="button" className="ib" aria-label={t("dir.reloadModels")} title={t("dir.reloadModels")} disabled={disabled || loading || saving}
        onClick={() => void loadCodexModels(true)}>
        <RefreshCw aria-hidden="true" size={14} />
      </button>
      {statusText && <small className="model-status" role="status">{statusText}</small>}
    </div>
  );
}
