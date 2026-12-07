import { useEffect } from "react";
import { Clapperboard, Coins, Info, Send, X } from "lucide-react";
import { getNodeDef } from "@dx/contracts";
import { approve, declinePending } from "../actions";
import { failureText, nodeTitle, PROVIDER_NAME, yuan } from "../format";
import { l10n, t } from "../i18n";
import { useStore } from "../store";
import { NODE_ICONS } from "./icons";
import { Box } from "lucide-react";

/**
 * Cost before compute: the plan, its price and what it sends, before anything runs. Approving is the
 * person's alone (render.approve is person-only); the run then starts against the canvas as it is now.
 */

/** What each provider receives, in the sheet's words. */
const SENDS: Record<string, string> = { "mosi-tts": "appr.sendsLine", "mosi-voice": "appr.sendsVoice", "mosi-asr": "appr.sendsSound", "mosi-vl": "appr.sendsPictures" };
export function ApprovalSheet() {
  const a = useStore((s) => s.approval);
  const view = useStore((s) => s.view);
  const set = useStore((s) => s.set);
  const close = () => set({ approval: null });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      if (e.key === "Enter" && e.metaKey && a?.quote && !a.busy) void approve(a.quote);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!a || !view) return null;
  const target = view.nodes.find((n) => n.id === a.nodeId);
  const notes = a.plan.steps.flatMap((s) => s.notes.map((n) => ({ node: s.nodeId, note: n })));
  const providers = [...new Set(a.plan.steps.map((s) => s.provider))];
  const b = view.budget;
  const max = a.quote?.maximum ?? a.plan.maximum;
  return (
    <div className="scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="sheet" role="dialog" aria-label={t("appr.title", { node: target ? nodeTitle(target) : "" })}>
        <div className="sh">
          <span className="mk">
            <Coins size={16} />
          </span>
          <div className="col grow">
            <span style={{ fontWeight: 500, fontSize: 14 }}>{t("appr.title", { node: target ? nodeTitle(target) : "" })}</span>
            <span className="label">
              {t("appr.steps", { n: a.plan.steps.length })} · {a.plan.priceBookVersion}
            </span>
          </div>
          <button className="ib" onClick={close}>
            <X />
          </button>
        </div>
        <div className="sb">
          {a.pending && (
            <div className="note" style={{ color: "var(--agent)" }}>
              <Clapperboard style={{ color: "var(--agent)" }} />
              <span>{t("appr.byDirector", { reason: a.pending.reason })}</span>
            </div>
          )}
          {a.plan.steps.map((s) => {
            const n = view.nodes.find((x) => x.id === s.nodeId);
            const def = getNodeDef(s.nodeType);
            const StepIcon = def ? (NODE_ICONS[def.icon] ?? Box) : Box;
            return (
              <div className="stp" key={s.nodeId}>
                {def && (
                  <span className="stp-ic" aria-hidden="true">
                    <StepIcon />
                  </span>
                )}
                <div className="col grow" style={{ gap: 2, minWidth: 0 }}>
                  <span style={{ fontWeight: 500, fontSize: 12.5 }}>{n ? nodeTitle(n) : s.nodeType}</span>
                  <span className="meta" style={{ overflowWrap: "anywhere" }}>{l10n(s.summary)}</span>
                </div>
                <span className="mono" style={{ fontSize: 12 }}>
                  {s.estimate.micros === 0 ? t("node.free") : yuan(s.estimate)}
                </span>
              </div>
            );
          })}
          {notes.map((x, i) => (
            <div className="note" key={i}>
              <Info />
              <span>{l10n(x.note)}</span>
            </div>
          ))}
          {a.plan.cached.length > 0 && (
            <div className="note">
              <Info />
              <span>{t("appr.cached", { n: a.plan.cached.length })}</span>
            </div>
          )}
          {providers.map((p) => (
            <div className="note" key={p}>
              <Send />
              <span>{p === "moss-image-hf" ? t("appr.free") : t(SENDS[p] ?? "appr.sends", { vendor: l10n(PROVIDER_NAME[p]) || p })}</span>
            </div>
          ))}
          <div className="total">
            <div className="col grow" style={{ gap: 3 }}>
              <span className="label">{t("appr.payAtMost")}</span>
              <span className="meta">{t("appr.ofCap", { cap: yuan(b.cap), spent: yuan(b.spent) })}</span>
            </div>
            <span className="big">{max.micros === 0 ? t("node.free") : yuan(max)}</span>
          </div>
          {a.failure && <div className="failure-line">{failureText(a.failure)}</div>}
          <div className="row">
            {a.pending && (
              <button
                className="btn ghost"
                onClick={() => {
                  void declinePending(a.pending!);
                  close();
                }}
              >
                {t("dir.decline")}
              </button>
            )}
            <span className="grow" />
            <button className="btn ghost" onClick={close}>
              {t("appr.cancel")}
            </button>
            <button className="btn primary lg" disabled={!a.quote || a.busy} onClick={() => a.quote && void approve(a.quote)} data-testid="approve">
              {t("appr.approve")} · {yuan(a.quote?.estimate ?? a.plan.estimate)}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
