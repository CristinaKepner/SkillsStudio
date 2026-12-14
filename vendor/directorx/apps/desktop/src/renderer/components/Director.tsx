import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Clapperboard, History, Loader, PenLine, Search, SquarePen, Trash2, X } from "lucide-react";
import type { PendingApproval } from "@dx/contracts";
import type { OutputRef, Plan } from "@dx/contracts/plan";
import type { ConversationSummary } from "@dx/director/conversation";
import type { DirectorReference } from "@dx/director/context";
import { branchConversation, declinePending, deleteConversation, newConversation, renameConversation, restoreConversation, reviewPending, startDirector, stopDirector } from "../actions";
import { dx } from "../bridge";
import { nodeTitle, yuan } from "../format";
import { lang, t } from "../i18n";
import { useStore, type TurnActivity } from "../store";
import { Prose } from "./Prose";
import { ThreadPrimitive } from "@assistant-ui/react";
import { DirectorComposer, DirectorMessageList, DirectorRuntimeHost } from "./DirectorAssistant";
import { CodexModelPicker } from "./CodexModelPicker";
import { RuntimeLogo } from "./RuntimeLogo";

export const RUNTIME_LABEL: Record<string, string> = { "claude-code": "Claude Code", codex: "Codex" };

/** The runtime the Director will use: the one chosen in Settings if it is installed, else the first found. */
export function useRuntime() {
  const runtimes = useStore((s) => s.runtimes);
  const pref = useStore((s) => s.app?.settings.runtime ?? null);
  return runtimes.find((r) => r.id === pref && r.available) ?? runtimes.find((r) => r.available) ?? null;
}

/** One assistant-ui runtime owns both Director surfaces; the bar and panel can swap without cancelling a turn. */
export function DirectorWorkspaceRuntime({ children }: { children: ReactNode }) {
  const turns = useStore((s) => s.turns);
  const active = turns.findLast(turn => turn.status === "working");
  const references = useRef<DirectorReference[]>([]);
  const submit = (text: string, attachments: import("@dx/director").DirectorAttachment[]) => {
    const ids = references.current;
    references.current = [];
    return startDirector(text, ids, attachments);
  };
  const reload = (turn: TurnActivity, sourceMessageId = `${turn.turnId}:a`) => startDirector(turn.intent, referencesOf(turn.context), turn.context?.attachments ?? [], turn.context, { kind: "reload", sourceMessageId });
  const edit = (turn: TurnActivity, text: string, attachments: import("@dx/director").DirectorAttachment[]) => {
    const context = turn.context ? { ...turn.context, attachments: [...attachments] } : attachments.length ? { selectedNodeIds: [], referencedNodeIds: [], attachments: [...attachments] } : undefined;
    return startDirector(text, referencesOf(turn.context), attachments, context, { kind: "edit", sourceMessageId: `${turn.turnId}:u` });
  };
  return <DirectorRuntimeHost turns={turns} working={!!active} submit={submit} reload={reload} edit={edit} cancel={() => active && void stopDirector(active.turnId)} onReference={(reference) => {
    if (!references.current.some((item) => item.kind === reference.kind && item.id === reference.id)) references.current.push(reference);
  }}>{children}</DirectorRuntimeHost>;
}

function referencesOf(context: TurnActivity["context"] | undefined): DirectorReference[] {
  if (!context) return [];
  return [
    ...context.referencedNodeIds.map((id) => ({ kind: "node" as const, id })),
    ...(context.referencedAssetHashes ?? []).map((id) => ({ kind: "asset" as const, id })),
    ...(context.referencedGroupIds ?? []).map((id) => ({ kind: "group" as const, id })),
  ];
}

/** The quote a step asked the person to approve, when the step is a run request. */
const requestedQuote = (st: TurnActivity["steps"][number]): string | null => (st.tool.endsWith("request_run") ? (((st.input ?? {}) as { quoteId?: unknown }).quoteId as string | undefined) ?? null : null);

const toolLabel = (tool: string) => {
  const k = `tool.${tool}`;
  const s = t(k);
  return s === k ? tool : s;
};

/** The Director's line at the bottom of the canvas, when its panel is closed. */
export function DirectorBar() {
  const view = useStore((s) => s.view);
  const turn = useStore((s) => s.turns.findLast(t => t.status === "working") ?? s.turns.at(-1));
  const runtime = useRuntime();
  if (!view) return null;
  const working = turn?.status === "working";
  const lastStep = turn?.steps.at(-1);
  const last = working ? (lastStep ? toolLabel(lastStep.tool) : `${t("dir.working")}…`) : view.summaries.at(-1)?.oneLine;
  return (
    <div className={`director-bar ${working ? "busy" : ""}`}>
      {last && (
        <div className="last">
          {working ? <Loader size={13} className="spin" style={{ color: "var(--agent)", flex: "none", marginTop: 2 }} /> : <Clapperboard size={13} style={{ color: "var(--agent)", flex: "none", marginTop: 2 }} />}
          <span>{last}</span>
        </div>
      )}
      {view.nodes.length === 0 && !working && (
        <div className="suggestions">
          {["dir.suggest1", "dir.suggest2", "dir.suggest3"].map((k) => (
            <ThreadPrimitive.Suggestion key={k} className="suggestion" prompt={t(k)} send={false}>
              {t(k)}
            </ThreadPrimitive.Suggestion>
          ))}
        </div>
      )}
      <div className="row">
        <span className="to" style={runtime ? undefined : { color: "var(--warn)" }} title={runtime?.path ?? t("dir.noRuntime")}>
          <RuntimeLogo id={runtime?.id ?? ""} />
          {!runtime && <Clapperboard />}
          {runtime ? RUNTIME_LABEL[runtime.id] : t("set.notFound")}
        </span>
        <DirectorComposer />
      </div>
    </div>
  );
}

/** The Director's panel: each turn as the person asked it, what it did, what it costs, and what needs them. */
export function DirectorPanel({ onClose, hideComposer = false }: { onClose?(): void; hideComposer?: boolean } = {}) {
  const view = useStore((s) => s.view);
  const turns = useStore((s) => s.turns);
  const runtimes = useStore((s) => s.runtimes);
  const app = useStore((s) => s.app);
  const set = useStore((s) => s.set);
  const runtime = useRuntime();
  const conversation = useStore((s) => s.conversation);
  const historyOpen = useStore((s) => s.historyOpen);
  // The conversation follows its newest step, unless the person has scrolled up to read.
  const scroller = useRef<HTMLDivElement>(null);
  if (!view) return null;
  const working = turns.some(turn => turn.status === "working");
  const earlier = turns.length === 0 ? view.summaries.filter((s) => s.phase === "director").slice(-3) : [];
  return (
    <aside className="side director">
      <div className="head">
        <span className="agent-mark" style={{ width: 28, height: 28 }}>
          <RuntimeLogo id={runtime?.id ?? ""} />
          {!runtime && <Clapperboard />}
        </span>
        <div className="col grow">
          <span className="t">{t("dir.title")}</span>
        </div>
        <label className="runtime-pick">
          <select
            value={runtime?.id ?? ""}
            onChange={async (e) => {
              const settings = await dx().settings.set({ runtime: e.target.value });
              if (app) set({ app: { ...app, settings } });
            }}
          >
            {runtimes.map((r) => (
              <option key={r.id} value={r.id} disabled={!r.available} title={r.version ?? undefined}>
                {r.label}
                {r.available ? "" : ` · ${t("set.notFound")}`}
              </option>
            ))}
          </select>
        </label>
        <button className={`ib ${historyOpen ? "on" : ""}`} data-testid="dir-history" title={t("hist.title")} aria-label={t("hist.title")} aria-pressed={historyOpen} onClick={() => set({ historyOpen: !historyOpen })}>
          <History />
        </button>
        <button className="ib" data-testid="dir-new" title={working ? t("hist.busy") : t("hist.new")} aria-label={t("hist.new")} disabled={working || (turns.length === 0 && !historyOpen)} onClick={() => void newConversation()}>
          <SquarePen />
        </button>
        <button className="ib" aria-label={lang() === "zh" ? "收起导演对话" : "Close Director chat"} onClick={onClose ?? (() => set({ panel: null }))}>
          <X />
        </button>
      </div>
      {!historyOpen && runtime?.id === "codex" && <CodexModelPicker />}
      {historyOpen ? (
        <HistoryView working={working} />
      ) : (
        <>
      {conversation && turns.length > 0 && (
        <div className="conv-bar" title={conversation.title}>
          <span className="ti">{conversation.title || t("hist.untitled")}</span>
          <span className="meta">
            {turnCount(turns.length)} · {when(conversation.createdAt)}
          </span>
        </div>
      )}
      <ThreadPrimitive.Root className="director-thread" data-empty={turns.length === 0}>
        <ThreadPrimitive.Viewport className="scroll" ref={scroller} autoScroll turnAnchor="bottom" scrollToBottomOnRunStart>
          {!runtime && <div className="failure-line" style={{ color: "var(--warn)" }}>{t("dir.noRuntime")}</div>}
          {turns.length === 0 && (
            <>
              {earlier.map((s) => (
                <div className="summary-card" key={s.eventId}>
                  <Prose text={s.fullText || s.oneLine} />
                </div>
              ))}
              <div className="dir-hero">
                <h2>{t("dir.welcome")}</h2>
              </div>
            </>
          )}
          <DirectorMessageList
            turns={turns}
            onBranch={(turn) => !working && turn.steps.length > 0 ? () => void branchConversation(turn.turnId) : undefined}
            renderAssistantExtras={(turn) => <TurnExtras turn={turn} pending={view.pendingApprovals} />}
          />
          <ThreadPrimitive.ViewportFooter className="dir-foot">
            <ThreadPrimitive.ScrollToBottom asChild>
              <button className="dir-scroll-bottom" type="button" aria-label={lang() === "zh" ? "滚动到底部" : "Scroll to bottom"}>
                <ChevronDown />
              </button>
            </ThreadPrimitive.ScrollToBottom>
            <PendingTray pending={view.pendingApprovals} turns={turns} />
            {!hideComposer && <DirectorComposer />}
            {!hideComposer && turns.length === 0 && <div className="dir-suggestions">
              {["dir.suggest1", "dir.suggest2", "dir.suggest3"].map((k) => <ThreadPrimitive.Suggestion key={k} prompt={t(k)} send={false}>{t(k)}</ThreadPrimitive.Suggestion>)}
            </div>}
          </ThreadPrimitive.ViewportFooter>
        </ThreadPrimitive.Viewport>
      </ThreadPrimitive.Root>
        </>
      )}
    </aside>
  );
}

// ─── the history: every conversation kept in this project ───────────────────────────────────────────

/** When, in a few words: a time today, a weekday this week, a date before that. */
function when(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const zh = lang() === "zh";
  const today = new Date();
  const days = Math.floor((startOfDay(today) - startOfDay(d)) / 86_400_000);
  if (days === 0) return d.toLocaleTimeString(zh ? "zh-CN" : "en-US", { hour: "2-digit", minute: "2-digit", hour12: !zh });
  if (days === 1) return t("hist.yesterday");
  if (days < 7) return d.toLocaleDateString(zh ? "zh-CN" : "en-US", { weekday: "short" });
  return d.toLocaleDateString(zh ? "zh-CN" : "en-US", { month: "short", day: "numeric", ...(d.getFullYear() !== today.getFullYear() ? { year: "numeric" } : {}) });
}
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const turnCount = (n: number) => (n === 1 ? t("hist.turn1") : t("hist.turns", { n }));

function groupOf(iso: string): "today" | "yesterday" | "week" | "earlier" {
  const days = Math.floor((startOfDay(new Date()) - startOfDay(new Date(iso))) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : days < 7 ? "week" : "earlier";
}

/**
 * The history, in place of the conversation: the current conversation first, then the others by when they were
 * last used, grouped by day. Clicking one brings it back into the panel; the Director is told of its turns the
 * next time it is asked something. Names can be changed; a conversation can be deleted for good.
 */
function HistoryView({ working }: { working: boolean }) {
  const history = useStore((s) => s.history);
  const conversation = useStore((s) => s.conversation);
  const turns = useStore((s) => s.turns);
  const [q, setQ] = useState("");
  const current: ConversationSummary | null =
    conversation && turns.length
      ? {
          id: conversation.id,
          title: conversation.title,
          createdAt: conversation.createdAt,
          updatedAt: turns.at(-1)?.startedAt ?? conversation.updatedAt,
          turns: turns.length,
          costUsd: turns.some((x) => x.costUsd !== null) ? turns.reduce((a, x) => a + (x.costUsd ?? 0), 0) : null,
          runtime: turns.at(-1)?.runtime ?? null,
          last: (turns.at(-1)?.result ?? "").split("\n").find((l) => l.trim())?.replace(/^#+\s*/, "") ?? null,
          active: true,
        }
      : null;
  const needle = q.trim().toLowerCase();
  const match = (c: ConversationSummary) => !needle || c.title.toLowerCase().includes(needle) || (c.last ?? "").toLowerCase().includes(needle);
  const groups = useMemo(() => {
    const out: Array<{ key: string; items: ConversationSummary[] }> = [];
    for (const c of history.filter(match)) {
      const key = groupOf(c.updatedAt);
      const g = out.find((x) => x.key === key);
      if (g) g.items.push(c);
      else out.push({ key, items: [c] });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [history, needle]);
  return (
    <div className="hist">
      <div className="hist-top">
        <label className="hist-search">
          <Search />
          <input value={q} placeholder={t("hist.search")} onChange={(e) => setQ(e.target.value)} />
        </label>
        <button className="btn secondary sm" disabled={working} title={working ? t("hist.busy") : undefined} onClick={() => void newConversation()}>
          <SquarePen />
          {t("hist.new")}
        </button>
      </div>
      <div className="hist-list">
        {current && match(current) && (
          <section>
            <h4 className="label">{t("hist.currentGroup")}</h4>
            <HistItem c={current} working={working} />
          </section>
        )}
        {groups.map((g) => (
          <section key={g.key}>
            <h4 className="label">{t(`hist.${g.key}`)}</h4>
            {g.items.map((c) => (
              <HistItem key={c.id} c={c} working={working} />
            ))}
          </section>
        ))}
        {!history.length && (
          <div className="hist-empty">
            <History />
            <span>{t("hist.empty")}</span>
          </div>
        )}
        {history.length > 0 && needle && !groups.length && !(current && match(current)) && <span className="hist-none">{t("hist.noMatch")}</span>}
      </div>
      <span className="hist-foot">{t("hist.kept")}</span>
    </div>
  );
}

function HistItem({ c, working }: { c: ConversationSummary; working: boolean }) {
  const set = useStore((s) => s.set);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(c.title);
  const [confirm, setConfirm] = useState(false);
  const open = () => {
    if (renaming || confirm) return;
    if (c.active) set({ historyOpen: false });
    else if (!working) void restoreConversation(c.id);
  };
  const commit = () => {
    setRenaming(false);
    if (name.trim() && name.trim() !== c.title) void renameConversation(c.id, name.trim());
    else setName(c.title);
  };
  return (
    <div
      className={`hist-item ${c.active ? "on" : ""} ${working && !c.active ? "locked" : ""}`}
      role="button"
      tabIndex={0}
      data-conversation={c.id}
      title={working && !c.active ? t("hist.busy") : c.active ? t("hist.backTo") : t("hist.restore")}
      onClick={open}
      onKeyDown={(e) => e.key === "Enter" && e.target === e.currentTarget && open()}
    >
      <div className="row">
        {renaming ? (
          <input
            className="rename"
            autoFocus
            value={name}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setName(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
              if (e.key === "Escape") {
                setName(c.title);
                setRenaming(false);
              }
            }}
          />
        ) : (
          <span className="ti">{c.title || t("hist.untitled")}</span>
        )}
        <span className="when">{when(c.updatedAt)}</span>
      </div>
      {c.last && !confirm && <span className="last">{c.last}</span>}
      {confirm ? (
        <div className="hist-confirm" onClick={(e) => e.stopPropagation()}>
          <span className="grow">{t("hist.deleteQ")}</span>
          <button className="btn ghost sm" onClick={() => setConfirm(false)}>
            {t("hist.cancel")}
          </button>
          <button
            className="btn danger sm"
            onClick={() => {
              setConfirm(false);
              void deleteConversation(c.id);
            }}
          >
            {t("hist.delete")}
          </button>
        </div>
      ) : (
        <div className="row meta">
          {c.active && <span className="cur">{t("hist.current")}</span>}
          <span>{turnCount(c.turns)}</span>
          {c.runtime && <span>· {RUNTIME_LABEL[c.runtime] ?? c.runtime}</span>}
          {c.costUsd !== null && <span>· ${c.costUsd.toFixed(2)}</span>}
          <span className="grow" />
          <span className="acts">
            <button
              className="ib xs"
              title={t("hist.rename")}
              aria-label={t("hist.rename")}
              onClick={(e) => {
                e.stopPropagation();
                setName(c.title);
                setRenaming(true);
              }}
            >
              <PenLine />
            </button>
            <button
              className="ib xs"
              title={t("hist.delete")}
              aria-label={t("hist.delete")}
              disabled={working}
              onClick={(e) => {
                e.stopPropagation();
                setConfirm(true);
              }}
            >
              <Trash2 />
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

/**
 * What waits for the person, at the foot of the panel: one line, opened as a list over the conversation. Each
 * request also sits in the turn that asked for it; "Show" scrolls there. Requests from an earlier session, whose
 * turns are gone, live here only.
 */
function PendingTray({ pending, turns }: { pending: PendingApproval[]; turns: TurnActivity[] }) {
  const [open, setOpen] = useState(false);
  const view = useStore((s) => s.view);
  useEffect(() => {
    if (!pending.length) setOpen(false);
  }, [pending.length]);
  if (!pending.length) return null;
  const total = pending.reduce((n, pa) => n + pa.quote.estimate.micros, 0);
  const waiting = pending.length === 1 ? t("dir.waitingOne") : t("dir.waiting", { n: pending.length });
  const inTurn = (pa: PendingApproval) => turns.some((tn) => tn.steps.some((st) => requestedQuote(st) === pa.quote.id));
  const show = (pa: PendingApproval) => {
    setOpen(false);
    const el = document.querySelector<HTMLElement>(`.turn [data-pending="${pa.id}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    el?.classList.add("flash");
    setTimeout(() => el?.classList.remove("flash"), 1200);
  };
  return (
    <div className="pending-tray">
      {open && (
        <div className="pending-pop" role="dialog" aria-label={waiting}>
          {[...pending]
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
            .map((pa) => {
              const node = view?.nodes.find((n) => n.id === pa.plan.steps.at(-1)?.nodeId);
              return (
                <div className="pending-item" key={pa.id}>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="nm grow">{node ? nodeTitle(node) : ""}</span>
                    <span className="mono">{yuan(pa.quote.estimate)}</span>
                  </div>
                  {pa.reason && <span className="why">“{pa.reason}”</span>}
                  <div className="row" style={{ gap: 6 }}>
                    <span className="meta grow">{inTurn(pa) ? t("dir.askedAt", { time: clock(pa.createdAt) }) : t("dir.earlier", { time: clock(pa.createdAt) })}</span>
                    {inTurn(pa) && (
                      <button className="btn ghost sm" onClick={() => show(pa)}>
                        {t("dir.show")}
                      </button>
                    )}
                    <button className="btn ghost sm" onClick={() => void declinePending(pa)}>
                      {t("dir.decline")}
                    </button>
                    <button className="btn primary sm" onClick={() => reviewPending(pa)}>
                      {t("dir.approve", { price: yuan(pa.quote.estimate) })}
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}
      <button className={`pending-line ${open ? "on" : ""}`} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="grow">{waiting}</span>
        <span className="mono">{yuan({ currency: "CNY", micros: total })}</span>
        <ChevronDown size={13} className="chev" />
      </button>
    </div>
  );
}

/** A time of day in the app's language (24-hour in Chinese). */
const clock = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString(lang() === "zh" ? "zh-CN" : "en-US", { hour: "2-digit", minute: "2-digit", hour12: lang() !== "zh" });
};

function PendingCard({ pa }: { pa: PendingApproval }) {
  const view = useStore((s) => s.view);
  const node = view?.nodes.find((n) => n.id === pa.plan.steps.at(-1)?.nodeId);
  return (
    <div className="approval-card" data-pending={pa.id}>
      <span className="label">{t("dir.wantsToRun")}</span>
      <div className="row">
        <span style={{ fontWeight: 500 }} className="grow">
          {node ? nodeTitle(node) : ""}
        </span>
        <span className="mono">{yuan(pa.quote.estimate)}</span>
      </div>
      {pa.reason && <span className="why">“{pa.reason}”</span>}
      <div className="row">
        <button className="btn primary sm" onClick={() => reviewPending(pa)}>
          {t("dir.approve", { price: yuan(pa.quote.estimate) })}
        </button>
        <button className="btn ghost sm" onClick={() => void declinePending(pa)}>
          {t("dir.decline")}
        </button>
      </div>
    </div>
  );
}

function TurnExtras({ turn, pending }: { turn: TurnActivity; pending: PendingApproval[] }) {
  const review = useStore(s => s.referenceReview?.turnId === turn.turnId ? s.referenceReview : null);
  return (
    <div className="turn-extras" data-turn={turn.turnId} data-status={turn.status}>
      {turn.plan && turn.plan.review.status !== "none" && turn.status !== "working" && <PlanReviewAction plan={turn.plan} />}
      {turn.steps.map((st) => {
        const asked = requestedQuote(st);
        const pa = asked ? pending.find((x) => x.quote.id === asked) : undefined;
        return pa ? <PendingCard key={pa.id} pa={pa} /> : null;
      })}
      {review && <button type="button" className="btn secondary sm" onClick={review.open}>
        {lang() === "zh" ? "查看并编辑重建草稿" : "Review reconstruction draft"}
      </button>}
      {turn.status === "stopped" && <span className="aui-message-stopped">{t("dir.stopped")}</span>}
    </div>
  );
}

function PlanReviewAction({ plan }: { plan: Plan }) {
  const [sending, setSending] = useState(false);
  const prompt = t("dir.approvePlanPrompt");
  const view = useStore((s) => s.view);
  const outputs = plan.items.flatMap((item) => item.outputRefs.map((ref) => ({ ref, itemId: item.id }))).slice(0, 8);
  const outputLabel = (ref: OutputRef): string => {
    if (ref.label) return ref.label;
    const nodeId = ref.locator.startsWith("node:") ? ref.locator.slice("node:".length) : "";
    const node = view?.nodes.find((candidate) => candidate.id === nodeId);
    return node ? nodeTitle(node) : t("dir.output");
  };
  return (
    <div className="plan-review-line">
      <div className="plan-review-copy">
        <span>{plan.review.status === "plan_review" ? t("dir.planReviewPlan") : t("dir.planReviewResult")}</span>
        {plan.review.reason && <span className="plan-review-reason">{plan.review.reason}</span>}
      </div>
      {outputs.length > 0 && (
        <div className="plan-review-outputs" aria-label={t("dir.outputs")}>
          {outputs.map(({ ref, itemId }) => {
            const nodeId = ref.locator.startsWith("node:") ? ref.locator.slice("node:".length) : "";
            const canOpen = Boolean(view?.nodes.some((node) => node.id === nodeId));
            return canOpen ? (
              <button className="plan-output" key={`${itemId}:${ref.id}`} onClick={() => useStore.getState().set({ selected: nodeId, panel: "inspector" })}>
                {outputLabel(ref)}
              </button>
            ) : (
              <span className="plan-output" key={`${itemId}:${ref.id}`}>{outputLabel(ref)}</span>
            );
          })}
        </div>
      )}
      <button className="btn primary sm" disabled={sending} onClick={() => { setSending(true); void startDirector(prompt).finally(() => setSending(false)); }}>
        {t("dir.continuePlan")}
      </button>
    </div>
  );
}
