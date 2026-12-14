import { useEffect, useRef, useState } from "react";

/** The child owns no bridge or project state: React events continue in the parent renderer. */
export function useDetachedTimeline(sceneId: string, onChange?: (detached: boolean) => void) {
  const [mount, setMount] = useState<HTMLElement | null>(null);
  const [error, setError] = useState("");
  const child = useRef<Window | null>(null);
  const cleanup = useRef<(() => void) | null>(null);
  const notify = useRef(onChange);
  notify.current = onChange;
  const attach = () => {
    cleanup.current?.(); cleanup.current = null;
    const popup = child.current; child.current = null;
    setMount(null); notify.current?.(false);
    if (popup && !popup.closed) popup.close();
  };
  useEffect(() => {
    setMount(null); notify.current?.(false);
    return () => {
      cleanup.current?.(); cleanup.current = null;
      const popup = child.current; child.current = null;
      if (popup && !popup.closed) popup.close();
    };
  }, [sceneId]);
  const detach = () => {
    if (child.current && !child.current.closed) { child.current.focus(); return; }
    cleanup.current?.(); cleanup.current = null;
    try {
      const popup = window.open("about:blank", "moss-stage-timeline", "popup=yes,width=1200,height=600");
      if (!popup) { setError("无法打开独立时间线 / Could not open timeline window"); return; }
      child.current = popup;
      popup.document.title = "时间线 · MossCreate";
      const base = popup.document.createElement("base"); base.href = document.baseURI;
      popup.document.head.append(base);
      const copyStyles = () => {
        popup.document.querySelectorAll("[data-stage-style]").forEach(node => node.remove());
        document.querySelectorAll('link[rel="stylesheet"], style').forEach(node => {
          const clone = node.cloneNode(true) as HTMLElement;
          clone.dataset.stageStyle = "true";
          popup.document.head.append(clone);
        });
        popup.document.documentElement.dataset.theme = document.documentElement.dataset.theme;
        popup.document.documentElement.lang = document.documentElement.lang;
      };
      copyStyles();
      popup.document.body.className = "stage-timeline-window";
      const container = popup.document.createElement("div");
      container.className = "stage-detached-root";
      popup.document.body.append(container);
      const observer = new MutationObserver(copyStyles);
      observer.observe(document.head, { childList: true, subtree: true, characterData: true });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "lang"] });
      const closed = () => {
        if (child.current !== popup) return;
        cleanup.current?.(); child.current = null; cleanup.current = null;
        setMount(null); notify.current?.(false);
      };
      popup.addEventListener("beforeunload", closed);
      popup.addEventListener("pagehide", closed);
      // Native window closure or renderer termination can skip unload delivery.
      const closedCheck = window.setInterval(() => { if (popup.closed) closed(); }, 250);
      const parentClosing = () => { if (!popup.closed) popup.close(); };
      window.addEventListener("beforeunload", parentClosing);
      cleanup.current = () => {
        observer.disconnect(); popup.removeEventListener("beforeunload", closed);
        popup.removeEventListener("pagehide", closed); window.clearInterval(closedCheck);
        window.removeEventListener("beforeunload", parentClosing);
      };
      setError(""); setMount(container); notify.current?.(true);
    } catch (failure) {
      attach(); setError(`无法打开独立时间线 / Could not open timeline window: ${String(failure)}`);
    }
  };
  return { mount, detach, attach, error };
}
