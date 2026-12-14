import { CircleAlert, CircleCheck, Clapperboard, Info } from "lucide-react";
import { useEffect, useState } from "react";
import { dx } from "../bridge";
import type { MediaToolStatus } from "../../shared/media-tools";
import { useStore } from "../store";

const ICON = { agent: Clapperboard, ok: CircleCheck, bad: CircleAlert, info: Info };

function MediaToolNotice() {
  const [status, setStatus] = useState<MediaToolStatus>({ phase: "idle" });
  const zh = useStore(s => s.lang === "zh");
  useEffect(() => {
    let current = true, changed = false;
    const tools = dx().mediaTools;
    const unsubscribe = tools.onStatus(update => { changed = true; setStatus(update); });
    void tools.status().then(initial => { if (current && !changed) setStatus(initial); });
    return () => { current = false; unsubscribe(); };
  }, []);
  if (status.phase === "installing") return (
    <div className="toast" role="status"><Info /><span className="tt">{zh ? "正在安装视频导出工具…" : "Installing video export tools…"}</span></div>
  );
  if (status.phase !== "failed") return null;
  return (
    <div className="toast" role="status" title={status.reason}>
      <CircleAlert /><span className="tt grow">{zh ? "视频导出工具安装失败" : "Video export tools could not be installed"}</span>
      <button className="btn secondary sm" onClick={() => void dx().mediaTools.retry()}>{zh ? "重试" : "Retry"}</button>
    </div>
  );
}

export function Toasts() {
  const toasts = useStore((s) => s.toasts);
  const dismiss = useStore((s) => s.dismiss);
  return (
    <div className="toasts" aria-live="polite">
      <MediaToolNotice />
      {toasts.map((x) => {
        const I = ICON[x.tone];
        return (
          <button key={x.id} className={`toast ${x.tone}`} onClick={() => dismiss(x.id)}>
            <I />
            <span className="col grow" style={{ alignItems: "flex-start", textAlign: "left" }}>
              <span className="tt">{x.title}</span>
              {x.sub && <span className="ts">{x.sub}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
