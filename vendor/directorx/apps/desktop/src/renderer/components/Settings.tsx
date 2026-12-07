import { useEffect, useRef, useState } from "react";
import { AudioLines, Bot, Coins, Cpu, EyeOff, Film, FolderClosed, Globe, KeyRound, RefreshCw, ShieldCheck, Sparkles, X } from "lucide-react";
import { SEEDANCE_MODELS } from "@dx/contracts";
import { SEEDANCE } from "@dx/gateway/pricebook";
import { setCap } from "../actions";
import { dx } from "../bridge";
import { yuan } from "../format";
import { lang as currentLang, setLang, t } from "../i18n";
import { useStore } from "../store";
import { CodexModelPicker } from "./CodexModelPicker";
import { useRuntime } from "./Director";
import { RuntimeLogo } from "./RuntimeLogo";

type Section = "keys" | "models" | "director" | "budget" | "general" | "privacy";

/** Keys (in the keychain), model ids, agent runtimes, the cap, language and theme, and what leaves the Mac. */
export function Settings() {
  const [section, setSection] = useState<Section>("keys");
  const content = useRef<HTMLDivElement>(null);
  const set = useStore((s) => s.set);
  useStore((s) => s.lang);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && set({ settingsOpen: false });
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [set]);
  useEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [section]);
  const nav: Array<[Section, string, typeof KeyRound]> = [
    ["keys", t("set.keys"), KeyRound],
    ["models", t("set.models"), Cpu],
    ["director", t("set.director"), Bot],
    ["budget", t("set.budget"), Coins],
    ["general", `${t("set.language")} · ${t("set.theme")}`, Globe],
    ["privacy", t("set.leaves"), ShieldCheck],
  ];
  return (
    <div className="scrim settings-scrim" onMouseDown={(e) => e.target === e.currentTarget && set({ settingsOpen: false })}>
      <div className="dialog" role="dialog" aria-label={t("set.title")}>
        <div className="dh">
          <span style={{ fontWeight: 500, fontSize: 15, flex: 1 }}>{t("set.title")}</span>
          <button className="ib" onClick={() => set({ settingsOpen: false })}>
            <X />
          </button>
        </div>
        <div className="dbody">
          <nav className="dnav">
            {nav.map(([k, label, I]) => (
              <button key={k} className={section === k ? "on" : ""} onClick={() => setSection(k)}>
                <I />
                {label}
              </button>
            ))}
          </nav>
          <div className="dcontent" ref={content}>
            {section === "keys" && <Keys />}
            {section === "models" && <Models />}
            {section === "director" && <Runtimes />}
            {section === "budget" && <Budget />}
            {section === "general" && <General />}
            {section === "privacy" && <Privacy />}
          </div>
        </div>
      </div>
    </div>
  );
}

async function refreshApp() {
  useStore.getState().set({ app: await dx().state() });
}

function Keys() {
  const app = useStore((s) => s.app);
  return (
    <>
      <span className="label">{t("set.keysNote")}</span>
      <KeyCard id="ark" title={t("set.ark")} sub={t("set.arkSub")} on={!!app?.keys.ark} status={app?.keys.ark ? `${t("set.connected")} · ····${app.keys.arkTail ?? ""}` : t("set.notSet")} />
      <KeyCard id="mosi" title={t("set.mosi")} sub={t("set.mosiSub")} on={!!app?.keys.mosi} status={app?.keys.mosi ? `${t("set.connected")} · ····${app.keys.mosiTail ?? ""}` : t("set.notSet")} />
      <KeyCard id="hf" title={t("set.hf")} sub={t("set.hfSub")} on={!!app?.keys.hf} status={app?.keys.hf ? t("set.connected") : t("set.freeQuota")} />
    </>
  );
}

const KEY_HINT = { ark: "ark-…", mosi: "sk-…", hf: "hf_…" } as const;

function KeyCard({ id, title, sub, on, status }: { id: "ark" | "hf" | "mosi"; title: string; sub: string; on: boolean; status: string }) {
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (value: string | null) => {
    setBusy(true);
    try {
      await dx().settings.setKeys({ [id]: value });
      setV("");
      await refreshApp();
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="set-key" data-key={id}>
      <div className="set-key-head">
        <span className="set-key-title">{title}</span>
        <span className={`set-state ${on ? "on" : ""}`}>{status}</span>
      </div>
      <span className="set-note">{sub}</span>
      <div className="set-key-row">
        <input aria-label={title} className="input key-input" type="password" autoComplete="off" spellCheck={false} placeholder={KEY_HINT[id]} value={v} onChange={(e) => setV(e.target.value.trim())} onKeyDown={(e) => e.key === "Enter" && v && void save(v)} />
        <button className="btn ghost sm" disabled={!v || busy} onClick={() => void save(v)}>
          {on ? t("set.save") : t("set.add")}
        </button>
        {on && (
          <button className="btn ghost sm" disabled={busy} onClick={() => void save(null)}>
            {t("set.remove")}
          </button>
        )}
      </div>
    </section>
  );
}

function Models() {
  const app = useStore((s) => s.app);
  const ids = app?.settings.modelIds ?? {};
  const save = async (key: string, value: string) => {
    const next = { ...ids, [key]: value.trim() };
    if (!value.trim()) delete next[key];
    await dx().settings.set({ modelIds: next });
    await refreshApp();
  };
  return (
    <>
      <span className="label">{t("set.modelsNote")}</span>
      <div className="models">
        {SEEDANCE_MODELS.map((k) => (
          <div className="mr" key={k}>
            <span style={{ width: 150, fontWeight: 500, fontSize: 12 }}>{SEEDANCE[k]?.label ?? k}</span>
            <input className="mono" defaultValue={ids[k] ?? ""} placeholder={SEEDANCE[k]?.modelId} spellCheck={false} onBlur={(e) => (e.target.value.trim() !== (ids[k] ?? "") ? void save(k, e.target.value) : undefined)} />
          </div>
        ))}
      </div>
      <span className="cs muted" style={{ fontSize: 11.5, lineHeight: 1.45 }}>
        {t("set.arkSub")}
      </span>
    </>
  );
}

function Runtimes() {
  const runtimes = useStore((s) => s.runtimes);
  const app = useStore((s) => s.app);
  const set = useStore((s) => s.set);
  const runtime = useRuntime();
  const [model, setModel] = useState(app?.settings.model ?? "");
  const choose = async (id: string) => {
    const settings = await dx().settings.set({ runtime: id });
    if (app) set({ app: { ...app, settings } });
  };
  return (
    <>
      <div className="row">
        <span className="label grow">{t("set.directorNote")}</span>
        <button className="btn ghost sm" onClick={async () => set({ runtimes: await dx().director.runtimes(true) })}>
          <RefreshCw />
        </button>
      </div>
      {runtimes.map((r) => (
        <button key={r.id} className={`set-option ${app?.settings.runtime === r.id ? "on" : ""}`} style={{ textAlign: "left" }} disabled={!r.available} onClick={() => void choose(r.id)}>
          <div className="row">
            <RuntimeLogo id={r.id} />
            <span className="ct grow">{r.label}</span>
            <span className={`chip ${r.available ? "ok" : "idle"}`}>
              <span className="dot" />
              {r.available ? r.version ?? "" : t("set.notFound")}
            </span>
          </div>
          <span className="cs mono">{r.path ?? r.note ?? ""}</span>
        </button>
      ))}
      {runtime?.id === "codex" ? <CodexModelPicker /> : runtime?.id === "claude-code" && <div className="field">
        <div className="fh">
          <span className="fn">{currentLang() === "zh" ? "Claude 模型" : "Claude model"}</span>
          <span className="note">optional</span>
        </div>
        <input
          className="input mono"
          value={model}
          placeholder="sonnet · opus …"
          onChange={(e) => setModel(e.target.value)}
          onBlur={async () => {
            const settings = await dx().settings.set({ model: model.trim() || null });
            if (app) set({ app: { ...app, settings } });
          }}
        />
      </div>}
      <span className="cs muted">{t("set.leaves3")}</span>
    </>
  );
}

function Budget() {
  const b = useStore((s) => s.view?.budget);
  const [v, setV] = useState(b ? String(b.cap.micros / 1e6) : "20");
  if (!b) return null;
  return (
    <>
      <div className="field">
        <div className="fh">
          <span className="fn">{t("set.cap")}</span>
          <span className="note">CNY</span>
        </div>
        <div className="row">
          <input className="input mono" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value.replace(/[^0-9.]/g, ""))} style={{ width: 160 }} />
          <button className="btn primary" disabled={!v || Number(v) * 1e6 === b.cap.micros} onClick={() => void setCap(Number(v))}>
            {t("set.save")}
          </button>
        </div>
        <span className="help">{t("set.capNote")}</span>
      </div>
      <div className="set-stat">
        <span className="cs mono">
          {t("title.spend", { spent: yuan(b.spent), cap: yuan(b.cap) })} · {yuan(b.reserved)} held
        </span>
      </div>
    </>
  );
}

function General() {
  const app = useStore((s) => s.app);
  const lang = useStore((s) => s.lang);
  const set = useStore((s) => s.set);
  const theme = app?.settings.theme ?? "dark";
  return (
    <>
      <div className="field">
        <span className="fn">{t("set.language")}</span>
        <div className="seg" style={{ width: 240 }}>
          {(["zh", "en"] as const).map((l) => (
            <button
              key={l}
              className={lang === l ? "on" : ""}
              onClick={async () => {
                setLang(l);
                const settings = await dx().settings.set({ language: l });
                set({ lang: l, app: app ? { ...app, settings } : app });
              }}
            >
              {l === "zh" ? "中文" : "English"}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="fn">{t("set.theme")}</span>
        <div className="seg" style={{ width: 300 }}>
          {(["dark", "light", "system"] as const).map((k) => (
            <button
              key={k}
              className={theme === k ? "on" : ""}
              onClick={async () => {
                const settings = await dx().settings.set({ theme: k });
                set({ app: app ? { ...app, settings } : app, theme: effectiveTheme(k) });
              }}
            >
              {t(`set.${k}`)}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

export function effectiveTheme(k: "dark" | "light" | "system"): "dark" | "light" {
  if (k !== "system") return k;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/**
 * Data & Privacy: what leaves this Mac, written the way a Mac app states its privacy: what is sent, to whom, when, and what never
 * leaves. One statement in grouped lists, in the order a person would check it.
 */
function Privacy() {
  const row = (Icon: typeof KeyRound, k: string, host?: string) => (
    <div className="pv-row" key={k}>
      <span className="pv-ic">
        <Icon />
      </span>
      <div className="col grow" style={{ gap: 3, minWidth: 0 }}>
        <div className="row" style={{ gap: 8, alignItems: "baseline" }}>
          <span className="pv-t">{t(`pv.${k}`)}</span>
          {host && <span className="pv-host">{host}</span>}
        </div>
        <span className="pv-d">{t(`pv.${k}.what`)}</span>
      </div>
    </div>
  );
  return (
    <div className="pv">
      <div className="pv-head">
        <ShieldCheck />
        <div className="col" style={{ gap: 4 }}>
          <span className="pv-title">{t("pv.title")}</span>
          <span className="pv-lede">{t("pv.lede")}</span>
        </div>
      </div>
      <section>
        <span className="pv-label">{t("pv.onRun")}</span>
        <div className="pv-group">
          {row(Film, "ark", "ark.cn-beijing.volces.com")}
          {row(AudioLines, "mosi", "api.mosi.cn")}
          {row(Sparkles, "hf", "openmoss-team-moss-image.hf.space")}
        </div>
        <span className="pv-foot">{t("pv.onRunFoot")}</span>
      </section>
      <section>
        <span className="pv-label">{t("pv.onAsk")}</span>
        <div className="pv-group">{row(Bot, "director")}</div>
      </section>
      <section>
        <span className="pv-label">{t("pv.stays")}</span>
        <div className="pv-group">
          {row(FolderClosed, "projects")}
          {row(KeyRound, "keys")}
          {row(Cpu, "settings")}
        </div>
      </section>
      <section>
        <span className="pv-label">{t("pv.never")}</span>
        <div className="pv-group">{row(EyeOff, "none")}</div>
      </section>
    </div>
  );
}
