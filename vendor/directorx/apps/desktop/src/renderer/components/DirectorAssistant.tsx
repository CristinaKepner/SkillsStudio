// Thread layout and action composition follow assistant-ui's official GPT example.
// See apps/desktop/THIRD_PARTY_NOTICES.md for source revision and MIT license.
import { createContext, forwardRef, useContext, useEffect, useMemo, useRef, type ComponentPropsWithoutRef, type ReactNode } from "react";
import { AuiIf, ActionBarMorePrimitive, ActionBarPrimitive, AssistantRuntimeProvider, AttachmentPrimitive, bindExternalStoreMessage, BranchPickerPrimitive, ComposerPrimitive, ErrorPrimitive, ExportedMessageRepository, MessagePrimitive, QueueItemPrimitive, ThreadPrimitive, createMessageQueue, groupPartByType, unstable_useMentionAdapter, useAui, useAuiState, useExternalStoreRuntime, type AppendMessage, type AttachmentAdapter, type CompleteAttachment, type DirectiveFormatter, type PendingAttachment, type ThreadMessageLike, type ToolCallMessagePartProps } from "@assistant-ui/react";
import { ArrowUp, Check, ChevronLeft, ChevronRight, Copy, Download, GitFork, MoreHorizontal, Pencil, Plus, RotateCcw, Square, Undo2, X } from "lucide-react";
import { t } from "../i18n";
import { nodeTitle } from "../format";
import { useStore, type TurnActivity } from "../store";
import type { DirectorAttachment, DirectorReference } from "@dx/director";
import { messagePath, type DirectorQueueItem } from "@dx/director/conversation";
import type { Plan } from "@dx/contracts/plan";
import { dx } from "../bridge";
import { moveHead, switchDirectorHead } from "../actions";
import { AssistantMarkdown } from "./AssistantMarkdown";
import { AssistantTool, AssistantToolGroup } from "./AssistantTool";
import { Tip } from "./NodeInfo";

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject => typeof value === "object" && value !== null && !Array.isArray(value);

function planProgress(plan: Plan): string {
  if (plan.review.status !== "none") return t("dir.planReview", { kind: plan.review.status === "plan_review" ? t("dir.planReviewPlan") : t("dir.planReviewResult") });
  const ready = plan.frontier.ready.length;
  const pending = plan.items.filter((item) => !["succeeded", "skipped"].includes(item.status)).length;
  return t("dir.planProgress", { ready, pending });
}

// Keep the visible composer language human-readable. The selected node id travels separately in DirectorContext.
const visibleMentionFormatter: DirectiveFormatter = {
  serialize: (item) => `@${item.label}`,
  parse: (text) => [{ kind: "text", text }],
};

const directorAttachmentAdapter: AttachmentAdapter = {
  accept: "image/*,video/*,audio/*,text/*,application/pdf,application/json",
  async add({ file }): Promise<PendingAttachment> {
    return {
      id: crypto.randomUUID(),
      type: file.type.startsWith("image/") ? "image" : "file",
      name: file.name,
      contentType: file.type || "application/octet-stream",
      file,
      status: { type: "requires-action", reason: "composer-send" },
    };
  },
  async send(attachment, options): Promise<CompleteAttachment> {
    if (options?.signal?.aborted) throw new DOMException("Attachment upload cancelled", "AbortError");
    const grants = await dx().files.grantDropped([attachment.file]);
    const grant = grants[0];
    if (!grant) throw new Error("The attachment could not be registered.");
    return {
      ...attachment,
      status: { type: "complete" },
      content: [{ type: "file", data: grant.grantId, sourceType: "id", filename: grant.name, mimeType: attachment.contentType ?? "application/octet-stream" }],
    };
  },
  async remove() {},
};

function messageInput(message: AppendMessage): { text: string; attachments: DirectorAttachment[] } {
  const text = typeof message.content === "string"
    ? message.content
    : message.content.filter((part) => part.type === "text").map((part) => part.text).join("\n");
  const attachments = (message.attachments ?? []).flatMap((attachment) => attachment.content.flatMap((part) => part.type === "file" && typeof part.data === "string" ? [{ grantId: part.data, name: attachment.name, ...(part.mimeType ? { mime: part.mimeType } : {}) }] : []));
  return { text, attachments };
}

type DirectorSubmit = (text: string, attachments: DirectorAttachment[]) => Promise<boolean>;

const DirectorReferenceContext = createContext<((reference: DirectorReference) => void) | null>(null);
const DirectorBranchContext = createContext<(() => void) | null>(null);
const DirectorTurnContext = createContext<TurnActivity | null>(null);
const DirectorMessageExtrasContext = createContext<ReactNode>(null);

export function DirectorReferenceProvider({ onReference, children }: { onReference: (reference: DirectorReference) => void; children: ReactNode }) {
  return <DirectorReferenceContext.Provider value={onReference}>{children}</DirectorReferenceContext.Provider>;
}

function toolResult(step: TurnActivity["steps"][number]): string {
  if (step.note?.key === "error") return [t(`error.${String(step.note.vars["code"] ?? "system")}`), String(step.note.vars["reason"] ?? "")].filter(Boolean).join(" · ");
  if (step.note) {
    const translated = t(`step.${step.note.key}`, step.note.vars);
    if (translated !== `step.${step.note.key}`) return translated;
  }
  return step.summary;
}

function toolLabel(tool: string): string {
  const translated = t(`tool.${tool}`);
  return translated === `tool.${tool}` ? tool : translated;
}

function attachmentsFor(turn: TurnActivity): ThreadMessageLike["attachments"] | undefined {
  const attachments = turn.context?.attachments.map((attachment) => ({
    id: attachment.grantId,
    type: "file" as const,
    name: attachment.name,
    contentType: attachment.mime,
    status: { type: "complete" as const },
    content: [{ type: "file" as const, data: attachment.grantId, sourceType: "id" as const, filename: attachment.name, mimeType: attachment.mime ?? "application/octet-stream" }],
  }));
  return attachments?.length ? attachments : undefined;
}

function messageForTurn(turn: TurnActivity, role: "user" | "assistant"): ThreadMessageLike {
  const at = new Date(turn.startedAt);
  if (role === "user") return { id: `${turn.turnId}:u`, role, content: turn.intent, metadata: { custom: { turnId: turn.turnId } }, ...(attachmentsFor(turn) ? { attachments: attachmentsFor(turn) } : {}), createdAt: Number.isNaN(at.getTime()) ? undefined : at };
  const answer = turn.result ?? turn.texts.join("\n");
  const parts: Array<JsonObject> = turn.steps.map((step) => ({
    type: "tool-call",
    toolCallId: step.callId,
    toolName: step.tool,
    args: isObject(step.input) ? step.input : {},
    argsText: isObject(step.input) ? JSON.stringify(step.input) : "{}",
    ...(step.ok === true ? { result: toolResult(step) } : {}),
    ...(step.ok === false ? { result: toolResult(step), isError: true } : {}),
    ...(step.structured ? { artifact: step.structured } : {}),
  }));
  if (turn.plan) parts.unshift({ type: "text", text: planProgress(turn.plan) });
  if (answer) parts.push({ type: "text", text: answer });
  return {
    id: `${turn.turnId}:a`,
    role,
    content: parts as unknown as ThreadMessageLike["content"],
    status: turn.status === "working" ? { type: "running" } : turn.status === "error" ? { type: "incomplete", reason: "error", error: turn.error ?? undefined } : turn.status === "stopped" ? { type: "incomplete", reason: "cancelled" } : { type: "complete", reason: "stop" },
    metadata: { custom: { turnId: turn.turnId } },
    createdAt: Number.isNaN(at.getTime()) ? undefined : at,
  };
}

/**
 * assistant-ui's fallback tool shape: one quiet row by default, with the host's
 * human-readable result behind disclosure. Raw arguments are intentionally not
 * shown; they are execution data, not a useful conversation transcript.
 */
function DirectorTool({ toolName, result, status, isError, artifact }: ToolCallMessagePartProps) {
  const resultKind = isObject(artifact) && typeof artifact["kind"] === "string" ? artifact["kind"] : undefined;
  return <AssistantTool label={toolLabel(toolName)} status={isError ? { type: "incomplete", reason: "error" } : status} result={result == null ? undefined : String(result)} resultKind={resultKind} />;
}

const ThreadIconButton = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<"button"> & { label: string }>(function ThreadIconButton({ label, children, ...props }, ref) {
  return <Tip text={label} side="top"><button type="button" className="ib" aria-label={label} {...props} ref={ref}>{children}</button></Tip>;
});

function MessageBranchPicker() {
  return (
    <BranchPickerPrimitive.Root className="message-branches" hideWhenSingleBranch>
      <BranchPickerPrimitive.Previous asChild><ThreadIconButton label={t("dir.previousVersion")}><ChevronLeft /></ThreadIconButton></BranchPickerPrimitive.Previous>
      <span className="message-branch-count"><BranchPickerPrimitive.Number />/<BranchPickerPrimitive.Count /></span>
      <BranchPickerPrimitive.Next asChild><ThreadIconButton label={t("dir.nextVersion")}><ChevronRight /></ThreadIconButton></BranchPickerPrimitive.Next>
    </BranchPickerPrimitive.Root>
  );
}

/**
 * The Director runs on assistant-ui: the runtime owns the composer state machine (send gating, IME, empty state),
 * and we keep the product's own turn semantics on top. assistant-ui's external-store runtime is its supported
 * adapter for exactly this kind of host-owned conversation.
 */
export function DirectorRuntime({ turns, working, submit, cancel, reload, edit, children }: {
  turns: readonly TurnActivity[];
  working: boolean;
  submit: (text: string, attachments: DirectorAttachment[]) => Promise<boolean>;
  cancel?: () => void;
  reload?: (turn: TurnActivity, sourceMessageId?: string) => Promise<boolean>;
  edit?: (turn: TurnActivity, text: string, attachments: DirectorAttachment[]) => Promise<boolean>;
  children: ReactNode;
}) {
  const submitRef = useRef(submit);
  const cancelRef = useRef(cancel);
  const reloadRef = useRef(reload);
  const editRef = useRef(edit);
  const conversationId = useStore((s) => s.conversation?.id ?? null);
  const messageGraph = useStore((s) => s.conversation?.messageGraph ?? null);
  submitRef.current = submit;
  cancelRef.current = cancel;
  reloadRef.current = reload;
  editRef.current = edit;
  const queue = useMemo(() => {
    let controller: ReturnType<typeof createMessageQueue>;
    controller = createMessageQueue({
      run: (message) => {
        controller.notifyBusy();
        const input = messageInput(message);
        const pending = submitRef.current(input.text, input.attachments);
        return pending.then((started) => {
          if (!started) throw new Error("Director turn did not start");
        });
      },
      cancel: () => cancelRef.current?.(),
    });
    return controller;
  }, []);
  const wasWorking = useRef(working);
  const previousConversationId = useRef(conversationId);
  const branchMessages = useRef<readonly ThreadMessageLike[]>([]);
  const persistedQueue = useRef(new Map<string, DirectorQueueItem>());
  const currentHead = useRef<string | null>(null);
  currentHead.current = messageGraph?.headId ?? null;
  useEffect(() => {
    if (working) queue.notifyBusy();
    else if (wasWorking.current) queue.notifyIdle();
    wasWorking.current = working;
  }, [queue, working]);
  useEffect(() => {
    if (previousConversationId.current !== null && previousConversationId.current !== conversationId) queue.clear();
    previousConversationId.current = conversationId;
  }, [conversationId, queue]);
  useEffect(() => {
    if (!conversationId) return;
    let alive = true;
    let hydrating = true;
    const toAppend = (item: DirectorQueueItem): AppendMessage => ({
      role: "user",
      createdAt: new Date(item.createdAt),
      content: [{ type: "text" as const, text: item.text }],
      parentId: item.parentMessageId,
      sourceId: null,
      runConfig: undefined,
      steer: item.lane === "steer",
      attachments: item.attachments.map((attachment) => ({
        id: attachment.grantId,
        type: "file" as const,
        name: attachment.name,
        contentType: attachment.mime,
        status: { type: "complete" as const },
        content: [{ type: "file" as const, data: attachment.grantId, sourceType: "id" as const, filename: attachment.name, mimeType: attachment.mime ?? "application/octet-stream" }],
      })),
      metadata: { custom: { directorQueueId: item.queueId } },
    });
    const sync = () => {
      const items = [...queue.adapter.items.map((item) => ({ item, lane: "queue" as const })), ...queue.adapter.steerItems.map((item) => ({ item, lane: "steer" as const }))].map(({ item, lane }, position) => {
        const prior = persistedQueue.current.get(item.id);
        const next: DirectorQueueItem = {
          queueId: item.id,
          text: item.prompt,
          attachments: item.parts.flatMap((part) => part.type === "file" && typeof part.data === "string" ? [{ grantId: part.data, name: part.filename ?? part.data, ...(part.mimeType ? { mime: part.mimeType } : {}) }] : []),
          lane,
          position,
          parentMessageId: prior?.parentMessageId ?? currentHead.current,
          createdAt: prior?.createdAt ?? new Date().toISOString(),
        };
        persistedQueue.current.set(item.id, next);
        return next;
      });
      for (const id of [...persistedQueue.current.keys()]) if (!items.some((item) => item.queueId === id)) persistedQueue.current.delete(id);
      void dx().director.replaceQueue(items);
    };
    const unsubscribe = queue.subscribe(() => {
      if (!hydrating) sync();
    });
    void dx().director.queue().then((stored) => {
      if (!alive) return;
      for (const item of stored) persistedQueue.current.set(item.queueId, item);
      if (stored.length) queue.hold();
      if (working && stored.length) queue.notifyBusy();
      for (const item of stored) queue.adapter[item.lane === "steer" ? "steer" : "enqueue"](toAppend(item));
      hydrating = false;
      sync();
      if (stored.length) queue.release();
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [conversationId, queue]);
  const messages = useMemo<ThreadMessageLike[]>(() => {
    const out: ThreadMessageLike[] = [];
    const visibleMessageIds = messageGraph ? new Set(messagePath(messageGraph).map((message) => message.id)) : null;
    for (const turn of turns) {
      if (visibleMessageIds && !visibleMessageIds.has(`${turn.turnId}:u`) && !visibleMessageIds.has(`${turn.turnId}:a`)) continue;
      if (!visibleMessageIds || visibleMessageIds.has(`${turn.turnId}:u`)) out.push(messageForTurn(turn, "user"));
      if (!visibleMessageIds || visibleMessageIds.has(`${turn.turnId}:a`)) out.push(messageForTurn(turn, "assistant"));
    }
    return out;
  }, [messageGraph, turns]);
  const repository = useMemo(() => {
    if (!messageGraph) return null;
    const byTurn = new Map(turns.map((turn) => [turn.turnId, turn]));
    const items = messageGraph.messages.flatMap((node) => {
      const turn = byTurn.get(node.turnId);
      if (!turn) return [];
      return [{ message: messageForTurn(turn, node.role), parentId: node.parentId }];
    });
    const repo = ExportedMessageRepository.fromBranchableArray(items, { headId: messageGraph.headId });
    const externalById = new Map(items.map((item) => [item.message.id, item.message]));
    for (const item of repo.messages) {
      const external = externalById.get(item.message.id);
      if (external) bindExternalStoreMessage(item.message, external);
    }
    return repo;
  }, [messageGraph, turns]);
  const runtime = useExternalStoreRuntime<ThreadMessageLike>({
    ...(repository ? { messageRepository: repository, setMessages: (next: readonly ThreadMessageLike[]) => { branchMessages.current = next; } } : { messages }),
    convertMessage: (m: ThreadMessageLike) => m,
    isRunning: working,
    onCancel: async () => {
      queue.notifyCancelled();
      cancelRef.current?.();
    },
    onReload: async (parentId, config) => {
      const sourceId = config.sourceId ?? parentId;
      const turnId = sourceId?.endsWith(":a") ? sourceId.slice(0, -2) : sourceId?.endsWith(":u") ? sourceId.slice(0, -2) : null;
      const turn = turnId ? turns.find((candidate) => candidate.turnId === turnId) : undefined;
      if (turn && !working) await reloadRef.current?.(turn, sourceId?.endsWith(":a") ? sourceId : undefined);
    },
    onEdit: async (message) => {
      const turnId = message.sourceId?.endsWith(":u") ? message.sourceId.slice(0, -2) : null;
      const turn = turnId ? turns.find((candidate) => candidate.turnId === turnId) : undefined;
      if (!turn || working) return;
      const input = messageInput(message);
      await editRef.current?.(turn, input.text, input.attachments);
    },
    onNew: async (message) => {
      const input = messageInput(message);
      if (input.text.trim() || input.attachments.length) await submitRef.current(input.text, input.attachments);
    },
    unstable_onBranchChange: repository ? (event) => {
      if (event.headId) void switchDirectorHead(event.headId);
    } : undefined,
    queue: queue.adapter,
    adapters: { attachments: directorAttachmentAdapter },
  });
  return <AssistantRuntimeProvider runtime={runtime}>{children}</AssistantRuntimeProvider>;
}

export function DirectorRuntimeHost({ turns, working, submit, cancel, reload, edit, onReference, children }: {
  turns: readonly TurnActivity[];
  working: boolean;
  submit: DirectorSubmit;
  cancel?: () => void;
  reload?: (turn: TurnActivity, sourceMessageId?: string) => Promise<boolean>;
  edit?: (turn: TurnActivity, text: string, attachments: DirectorAttachment[]) => Promise<boolean>;
  onReference: (reference: DirectorReference) => void;
  children: ReactNode;
}) {
  return (
    <DirectorRuntime turns={turns} working={working} submit={submit} cancel={cancel} reload={reload} edit={edit}>
      <DirectorReferenceProvider onReference={onReference}>{children}</DirectorReferenceProvider>
    </DirectorRuntime>
  );
}

/** The composer follows assistant-ui's GPT layout: attachments and input on the bar, one stateful primary action. */
export function DirectorComposer({ onReference, maxRows = 8, preset }: {
  onReference?: (reference: DirectorReference) => void; maxRows?: number;
  /** A guided request shares the normal composer while keeping its supplied text and attachments fixed. */
  preset?: { inputTestId: string; sendTestId: string; cancelTestId: string };
}) {
  const hostReference = useContext(DirectorReferenceContext);
  const aui = useAui();
  const view = useStore((s) => s.view);
  const nodes = view?.nodes ?? [];
  const mention = unstable_useMentionAdapter({
    includeModelContextTools: false,
    formatter: visibleMentionFormatter,
    items: useMemo(() => [
      ...nodes.map((node) => ({ id: node.id, type: "node", label: nodeTitle(node), description: node.type })),
      ...Object.values(view?.assets ?? {}).slice(0, 80).map((asset) => ({ id: asset.hash, type: "asset", label: asset.name ?? asset.hash.slice(0, 16), description: asset.mediaType })),
      ...(view?.groups ?? []).map((group) => ({ id: group.id, type: "group", label: group.title, description: "group" })),
    ], [nodes, view?.assets, view?.groups]),
  });
  return (
    <ComposerPrimitive.Root className="dir-input" onSubmit={(event) => {
      event.preventDefault();
      // Director follow-ups wait for the current canvas operation; they must not steer/cancel it.
      aui.composer.send({ steer: false });
    }}>
      <ComposerPrimitive.AttachmentDropzone asChild>
      <div className="dir-composer-shell">
      <div className="dir-attachment-list">
        <ComposerPrimitive.Attachments>
          {() => (
            <AttachmentPrimitive.Root className="dir-attachment">
              <AttachmentPrimitive.Name />
              <AttachmentPrimitive.Remove aria-label={t("dir.removeAttachment")} title={t("dir.removeAttachment")}><X /></AttachmentPrimitive.Remove>
            </AttachmentPrimitive.Root>
          )}
        </ComposerPrimitive.Attachments>
      </div>
      <ComposerPrimitive.Queue>
        {() => (
          <div className="dir-queue-item">
            <QueueItemPrimitive.Text />
            <QueueItemPrimitive.Remove aria-label={t("dir.removeQueued")} title={t("dir.removeQueued")}><X /></QueueItemPrimitive.Remove>
          </div>
        )}
      </ComposerPrimitive.Queue>
      <div className="dir-input-row">
        <ComposerPrimitive.AddAttachment asChild disabled={!!preset}>
          <ThreadIconButton className="dir-attach" label={t("dir.attach")}><Plus /></ThreadIconButton>
        </ComposerPrimitive.AddAttachment>
        <ComposerPrimitive.TriggerPopoverRoot>
          <ComposerPrimitive.TriggerPopover char="@" adapter={mention.adapter} className="dir-mention-pop" aria-label={t("dir.references")}>
            <ComposerPrimitive.TriggerPopover.Directive formatter={mention.directive.formatter} onInserted={(item) => {
              if (preset) return;
              mention.directive.onInserted?.(item);
              const reference: DirectorReference = item.type === "asset" ? { kind: "asset", id: item.id } : item.type === "group" ? { kind: "group", id: item.id } : { kind: "node", id: item.id };
              onReference?.(reference);
              hostReference?.(reference);
            }} />
            <ComposerPrimitive.TriggerPopoverItems>
              {(items) => items.map((item, index) => (
                <ComposerPrimitive.TriggerPopoverItem className="dir-mention-item" key={item.id} item={item} index={index}>
                  <span className="dir-mention-name">{item.label}</span>
                  {item.description && <span className="dir-mention-type">{item.description}</span>}
                </ComposerPrimitive.TriggerPopoverItem>
              ))}
            </ComposerPrimitive.TriggerPopoverItems>
          </ComposerPrimitive.TriggerPopover>
          <ComposerPrimitive.Input
            id={preset?.inputTestId ?? "director-input"}
            data-testid={preset?.inputTestId}
            readOnly={!!preset}
            addAttachmentOnPaste={!preset}
            className="dir-box"
            rows={1}
            minRows={1}
            maxRows={maxRows}
            submitMode="enter"
            placeholder={t("dir.placeholder")}
            aria-label={t("dir.inputLabel")}
            enterKeyHint="send"
          />
        </ComposerPrimitive.TriggerPopoverRoot>
        <AuiIf condition={(state) => state.composer.canCancel}>
          <ComposerPrimitive.Cancel data-testid={preset?.cancelTestId} className="cancel" title={t("dir.stop")} aria-label={t("dir.stop")}>
            <Square fill="currentColor" />
          </ComposerPrimitive.Cancel>
        </AuiIf>
        <AuiIf condition={(state) => !state.composer.canCancel}>
          <ComposerPrimitive.Send data-testid={preset?.sendTestId} className="send" aria-label={t("dir.send")}>
            <ArrowUp />
          </ComposerPrimitive.Send>
        </AuiIf>
      </div>
      </div>
      </ComposerPrimitive.AttachmentDropzone>
    </ComposerPrimitive.Root>
  );
}

export const DirectorUserMessage = () => {
  const turn = useContext(DirectorTurnContext);
  const branch = useContext(DirectorBranchContext);
  return <MessagePrimitive.Root className="aui-message aui-message-user" data-role="user">
    <div className="aui-message-attachments">
      <MessagePrimitive.Attachments>
        {() => <AttachmentPrimitive.Root className="message-attachment"><AttachmentPrimitive.Name /></AttachmentPrimitive.Root>}
      </MessagePrimitive.Attachments>
    </div>
    <div className="bubble aui-message-bubble"><MessagePrimitive.Parts /></div>
    <div className="message-actions">
      <ActionBarPrimitive.Root hideWhenRunning className="aui-action-bar aui-user-action-bar">
        <ActionBarPrimitive.Copy asChild>
          <ThreadIconButton label={t("dir.copyMessage")}>
            <AuiIf condition={(state) => state.message.isCopied}><Check /></AuiIf>
            <AuiIf condition={(state) => !state.message.isCopied}><Copy /></AuiIf>
          </ThreadIconButton>
        </ActionBarPrimitive.Copy>
        {turn?.source !== "reference-video" && <ActionBarPrimitive.Edit asChild><ThreadIconButton label={t("dir.edit")}><Pencil /></ThreadIconButton></ActionBarPrimitive.Edit>}
        {branch && (
          <ActionBarMorePrimitive.Root>
            <ActionBarMorePrimitive.Trigger asChild><ThreadIconButton label={t("dir.more")}><MoreHorizontal /></ThreadIconButton></ActionBarMorePrimitive.Trigger>
            <ActionBarMorePrimitive.Content className="menu aui-action-menu" side="bottom" align="end" sideOffset={6}>
              <ActionBarMorePrimitive.Item className="menu-item" onSelect={branch}><GitFork />{t("dir.branch")}</ActionBarMorePrimitive.Item>
            </ActionBarMorePrimitive.Content>
          </ActionBarMorePrimitive.Root>
        )}
      </ActionBarPrimitive.Root>
      <MessageBranchPicker />
    </div>
  </MessagePrimitive.Root>;
};

const EditComposer = () => (
  <ComposerPrimitive.Root className="dir-input dir-edit-input">
    <ComposerPrimitive.Input id="director-edit-input" className="dir-box" rows={1} minRows={1} maxRows={8} submitMode="enter" />
    <div className="dir-edit-actions">
      <ComposerPrimitive.Cancel className="btn ghost sm" title={t("dir.cancelEdit")} aria-label={t("dir.cancelEdit")}>{t("dir.cancelEdit")}</ComposerPrimitive.Cancel>
      <ComposerPrimitive.Send className="btn primary sm" aria-label={t("dir.saveEdit")}>{t("dir.saveEdit")}<ArrowUp /></ComposerPrimitive.Send>
    </div>
  </ComposerPrimitive.Root>
);

export const DirectorAssistantMessage = () => {
  const turn = useContext(DirectorTurnContext);
  const extras = useContext(DirectorMessageExtrasContext);
  const last = useAuiState((state) => state.message.isLast);
  return <MessagePrimitive.Root className="dir-answer aui-message aui-message-assistant" data-role="assistant" data-last={last}>
    <div className="aui-message-content">
      <MessagePrimitive.GroupedParts groupBy={groupPartByType({ "tool-call": ["group-tool"] })}>
        {({ part, children }) => {
          if (part.type === "group-tool") {
            return <AssistantToolGroup label={part.indices.length === 1 ? t("dir.oneTool") : t("dir.tools", { n: part.indices.length })} active={part.status.type === "running"}>{children}</AssistantToolGroup>;
          }
          if (part.type === "text") return <AssistantMarkdown />;
          if (part.type === "tool-call") return part.toolUI ?? <DirectorTool {...part} />;
          if (part.type === "indicator") return <span className="aui-message-indicator" role="status" aria-label={t("dir.working")} />;
          return null;
        }}
      </MessagePrimitive.GroupedParts>
      {extras}
      <MessagePrimitive.Error><ErrorPrimitive.Root className="aui-message-error"><ErrorPrimitive.Message /></ErrorPrimitive.Root></MessagePrimitive.Error>
    </div>
    <div className="message-actions">
      <ActionBarPrimitive.Root hideWhenRunning className="aui-action-bar aui-assistant-action-bar">
        <ActionBarPrimitive.Copy asChild>
          <ThreadIconButton label={t("dir.copy")}>
            <AuiIf condition={(state) => state.message.isCopied}><Check /></AuiIf>
            <AuiIf condition={(state) => !state.message.isCopied}><Copy /></AuiIf>
          </ThreadIconButton>
        </ActionBarPrimitive.Copy>
        {turn?.source !== "reference-video" && <ActionBarPrimitive.Reload asChild><ThreadIconButton label={t("dir.retry")}><RotateCcw /></ThreadIconButton></ActionBarPrimitive.Reload>}
        <ActionBarMorePrimitive.Root>
          <ActionBarMorePrimitive.Trigger asChild><ThreadIconButton label={t("dir.more")}><MoreHorizontal /></ThreadIconButton></ActionBarMorePrimitive.Trigger>
          <ActionBarMorePrimitive.Content className="menu aui-action-menu" side="bottom" align="start" sideOffset={6}>
            <ActionBarPrimitive.ExportMarkdown asChild><ActionBarMorePrimitive.Item className="menu-item"><Download />{t("dir.exportMarkdown")}</ActionBarMorePrimitive.Item></ActionBarPrimitive.ExportMarkdown>
            {turn?.checkpointId && <ActionBarMorePrimitive.Item className="menu-item" data-testid="undo-turn" onSelect={() => void moveHead(turn.checkpointId!)}><Undo2 />{t("dir.undoTurn")}</ActionBarMorePrimitive.Item>}
            {turn && <div className="aui-message-info">
              <span>{turn.runtime === "claude-code" ? "Claude Code" : turn.runtime === "codex" ? "Codex" : turn.runtime}{turn.model ? ` · ${turn.model}` : ""}</span>
              {turn.costUsd !== null && <span>{t("dir.cost", { cost: turn.costUsd.toFixed(3) })}</span>}
            </div>}
          </ActionBarMorePrimitive.Content>
        </ActionBarMorePrimitive.Root>
      </ActionBarPrimitive.Root>
      <MessageBranchPicker />
    </div>
  </MessagePrimitive.Root>;
};

/** Render the transcript through assistant-ui's message list instead of rebuilding turn rows around it. */
export function DirectorMessageList({
  turns,
  onBranch,
  renderAssistantExtras,
}: {
  turns: readonly TurnActivity[];
  onBranch?: (turn: TurnActivity) => (() => void) | undefined;
  renderAssistantExtras?: (turn: TurnActivity) => ReactNode;
}) {
  const byId = useMemo(() => new Map(turns.map((turn) => [turn.turnId, turn])), [turns]);
  return (
    <ThreadPrimitive.Messages>
      {({ message }) => {
        const turn = byId.get(message.id.slice(0, -2));
        if (!turn) return null;
        const branch = message.role === "user" ? onBranch?.(turn) : undefined;
        return (
          <div className={`aui-thread-row ${message.role === "assistant" ? "turn" : ""}`} data-message-id={message.id} data-turn={turn.turnId} {...(message.role === "assistant" ? { "data-status": turn.status } : {})}>
            <DirectorBranchContext.Provider value={branch ?? null}>
              <DirectorTurnContext.Provider value={turn}>
                <DirectorMessageExtrasContext.Provider value={message.role === "assistant" ? renderAssistantExtras?.(turn) : null}>
                  {message.composer.isEditing ? <EditComposer /> : message.role === "user" ? <DirectorUserMessage /> : <DirectorAssistantMessage />}
                </DirectorMessageExtrasContext.Provider>
              </DirectorTurnContext.Provider>
            </DirectorBranchContext.Provider>
          </div>
        );
      }}
    </ThreadPrimitive.Messages>
  );
}
