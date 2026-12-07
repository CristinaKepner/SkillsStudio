import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AssistantRuntimeProvider, ThreadPrimitive, useExternalStoreRuntime,
  type AppendMessage, type ThreadMessageLike } from "@assistant-ui/react";
import { Clapperboard, History, SquarePen, X } from "lucide-react";
import { DirectorComposer, DirectorUserMessage, DirectorAssistantMessage } from "../components/DirectorAssistant";
import { useRuntime } from "../components/Director";
import { RuntimeLogo } from "../components/RuntimeLogo";
import { t } from "../i18n";
import { useStore } from "../store";
import { getStageTutorial, setTutorialDemo, useStageTutorial, type TutorialScope } from "./stage-tutorial";
import { requestTutorialDemo } from "./tutorial-demo-bridge";
import "./TutorialDirector.css";

const Context = createContext<{ zh: boolean; running: boolean; ready: boolean; canSend: boolean; error?: string } | null>(null);
const promptFor = (zh: boolean) => zh
  ? "请创建一个 8 秒排练场：安排两位角色、桌子和基础布景，设置全景、推进、环绕三台摄像机，并留出人物走位空间。"
  : "Create an 8-second rehearsal scene with two characters, a table and simple scenery; add wide, dolly and orbit cameras, and leave room for the characters to move.";
const completeFor = (zh: boolean) => zh
  ? "排练场已创建：两位角色、三台摄像机和 8 秒预演。接下来按教程体验视角移动、规划动线与角色动作。"
  : "The rehearsal scene is ready: two characters, three cameras and an 8-second preview. Continue the guide to explore navigation, routes and character animation.";
const message = (id: string, role: "user" | "assistant", text: string): ThreadMessageLike => ({ id, role,
  content: [{ type: "text", text }], ...(role === "assistant" ? { status: { type: "complete", reason: "stop" } as const } : {}) });

/** Nested assistant-ui runtime: never reads or mutates real Director messages, drafts, queue or model adapters. */
export function TutorialDirector({ scope, children }: { scope: TutorialScope; children: ReactNode }) {
  const zh = useStore(state => state.lang) === "zh", tutorial = useStageTutorial(scope);
  const [messages, setMessages] = useState<ThreadMessageLike[]>(() => tutorial.demo.status === "ready"
    ? [message("tutorial-request", "user", promptFor(zh)), message("tutorial-ready", "assistant", completeFor(zh))]
    : [message("tutorial-welcome", "assistant", zh
      ? "先从一个排练场开始。发送下方请求，我会准备角色、布景和镜头。"
      : "Let’s start with a rehearsal scene. Send the request below and I’ll prepare the characters, scenery and camera shots.")]);
  const [running, setRunning] = useState(false);
  const pending = useRef<AbortController | null>(null), mounted = useRef(false);
  const canSend = tutorial.isActive && tutorial.step === "director" && tutorial.demo.status !== "ready" && !running;
  const cancel = () => {
    pending.current?.abort(); pending.current = null;
    if (!mounted.current) return;
    setRunning(false);
    const current = getStageTutorial(scope);
    if (current.isActive && current.demo.status !== "ready") {
      setTutorialDemo("idle", undefined, scope);
      setMessages(previous => [...previous, message(`tutorial-cancel-${previous.length}`, "assistant",
        zh ? "已停止。准备好后可再次发送。" : "Stopped. Send the request again when you are ready.")]);
    }
  };
  const send = async (input: AppendMessage) => {
    const current = getStageTutorial(scope);
    if (pending.current || !current.isActive || current.step !== "director" || current.demo.status === "ready") return;
    const controller = new AbortController(); pending.current = controller;
    setRunning(true); setTutorialDemo("creating", undefined, scope);
    const text = input.content.flatMap(part => part.type === "text" ? [part.text] : []).join("\n");
    setMessages(previous => [...previous, message(`tutorial-request-${previous.length}`, "user", text || promptFor(zh))]);
    try {
      const created = await requestTutorialDemo(scope, controller.signal);
      if (!mounted.current || pending.current !== controller || controller.signal.aborted) return;
      const latest = getStageTutorial(scope);
      if (!latest.isActive || latest.demo.status === "ready") return;
      if (created) setTutorialDemo("ready", undefined, scope);
      else setTutorialDemo("error", zh ? "未能创建练习场景，请重新发送。" : "The practice scene could not be created. Send the request again.", scope);
    } catch (error) {
      const latest = getStageTutorial(scope);
      if (mounted.current && pending.current === controller && !controller.signal.aborted && latest.isActive && latest.demo.status !== "ready")
        setTutorialDemo("error", error instanceof Error ? error.message : String(error), scope);
    } finally {
      if (pending.current === controller) { pending.current = null; if (mounted.current) setRunning(false); }
    }
  };
  const runtime = useExternalStoreRuntime<ThreadMessageLike>({ messages, convertMessage: item => item,
    isRunning: running, isDisabled: !canSend && !running, onNew: send, onCancel: async () => cancel() });
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; pending.current?.abort(); pending.current = null; };
  }, []);
  useEffect(() => {
    runtime.thread.composer.setText(tutorial.demo.status === "ready" ? "" : promptFor(zh));
  }, [runtime, tutorial.demo.status, zh]);
  useEffect(() => {
    if (tutorial.demo.status === "ready") setMessages(previous => previous.some(item => item.id === "tutorial-ready")
      ? previous : [...previous, message("tutorial-ready", "assistant", completeFor(zh))]);
  }, [tutorial.demo.status, zh]);
  return <AssistantRuntimeProvider runtime={runtime}><Context.Provider value={{ zh, running,
    ready: tutorial.demo.status === "ready", canSend, error: tutorial.demo.error }}>{children}</Context.Provider></AssistantRuntimeProvider>;
}

export function TutorialDirectorComposer() {
  const state = useContext(Context)!;
  return <div data-testid="tutorial-director-composer">
    <DirectorComposer maxRows={3} preset={{ inputTestId: "tutorial-director-input", sendTestId: "tutorial-director-send", cancelTestId: "tutorial-director-cancel" }} />
    {state.error && <p className="tutorial-director-error" role="alert">{state.error}</p>}
  </div>;
}

export function TutorialDirectorConversation({ onClose }: { onClose(): void }) {
  const state = useContext(Context)!, runtime = useRuntime();
  return <aside className="side director" data-testid="tutorial-director-thread">
    <div className="head">
      <span className="agent-mark" style={{ width: 28, height: 28 }}>
        <RuntimeLogo id={runtime?.id ?? ""} />{!runtime && <Clapperboard />}
      </span>
      <div className="col grow"><span className="t">{t("dir.title")}</span></div>
      {runtime && <label className="runtime-pick"><select disabled value={runtime.id} aria-label={state.zh ? "导演模型" : "Director runtime"}>
        <option value={runtime.id}>{runtime.label}</option>
      </select></label>}
      <button className="ib" disabled title={t("hist.title")} aria-label={t("hist.title")}><History /></button>
      <button className="ib" disabled title={t("hist.new")} aria-label={t("hist.new")}><SquarePen /></button>
      <button className="ib" type="button" aria-label={state.zh ? "收起导演对话" : "Close Director chat"} onClick={onClose}><X /></button>
    </div>
    <ThreadPrimitive.Root className="director-thread" data-empty="false">
      <ThreadPrimitive.Viewport className="scroll" autoScroll turnAnchor="bottom" scrollToBottomOnRunStart>
        <ThreadPrimitive.Messages>{({ message: item }) => <div className={`aui-thread-row${item.role === "assistant" ? " turn" : ""}`} data-message-id={item.id}>
          {item.role === "user" ? <DirectorUserMessage /> : <DirectorAssistantMessage />}
        </div>}</ThreadPrimitive.Messages>
        {state.running && <p role="status">{state.zh ? "正在搭建场景…" : "Setting up the scene…"}</p>}
      </ThreadPrimitive.Viewport>
    </ThreadPrimitive.Root>
  </aside>;
}
