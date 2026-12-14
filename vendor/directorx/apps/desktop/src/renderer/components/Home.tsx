import { useState } from "react";
import { FolderOpen, Plus } from "lucide-react";
import { loadConversation } from "../actions";
import { dx } from "../bridge";
import { t } from "../i18n";
import { useStore } from "../store";
import { openOther } from "./TitleBar";

/** No project open: make one (it lands in ~/DirectorX), open a .dxproj folder, or pick a recent one. */
export function Home() {
  const app = useStore((s) => s.app);
  const set = useStore((s) => s.set);
  useStore((s) => s.lang);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const create = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await dx().project.create(title.trim() || t("home.untitled"));
      set({ project: r.project, view: r.view, app: await dx().state(), selected: null, stageFocus: null, panel: null, turns: [], historyOpen: false });
      await loadConversation();
    } catch (err) {
      useStore.getState().toast({ tone: "bad", title: String((err as Error).message ?? err) });
    } finally {
      setBusy(false);
    }
  };
  const recent = app?.settings.recent ?? [];
  return (
    <div className="home">
      <div className="titlebar" style={{ position: "absolute", top: 0, left: 0, right: 0, borderBottom: 0, background: "transparent" }}>
        <span className="spacer" />
      </div>
      <div className="home-card">
        <div className="home-brand">
          <span className="mark" style={{ width: 24, height: 24, lineHeight: "24px" }}>
            D
          </span>
          <span className="label">DirectorX</span>
        </div>
        <h1>{t("home.title")}</h1>
        <p>{t("home.lede")}</p>
        <div className="col" style={{ gap: 8 }}>
          <label className="label" htmlFor="project-title">{t("home.new")}</label>
          <div className="row">
            <input id="project-title" className="input" autoFocus value={title} placeholder={t("home.newPlaceholder")} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && void create()} />
            <button className="btn primary lg" disabled={busy} onClick={() => void create()}>
              <Plus />
              {t("home.create")}
            </button>
          </div>
        </div>
        <div className="col" style={{ gap: 4 }}>
          <div className="row">
            <span className="label grow">{t("home.recent")}</span>
            <button className="btn ghost sm" onClick={() => void openOther()}>
              <FolderOpen />
              {t("home.open")}
            </button>
          </div>
          {recent.length === 0 && <span className="muted" style={{ fontSize: 12, padding: "6px 10px" }}>{t("home.noRecent")}</span>}
          {recent.slice(0, 6).map((r) => (
            <button key={r.dir} className="recent-item" onClick={() => void openOther(r.dir)}>
              <span className="col grow" style={{ alignItems: "flex-start", minWidth: 0 }}>
                <span style={{ fontWeight: 500 }}>{r.title}</span>
                <span className="dir" style={{ maxWidth: "100%" }}>
                  {r.dir}
                </span>
              </span>
              <span className="meta">{new Date(r.openedAt).toLocaleDateString()}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
