// Adapted from assistant-ui's official ToolFallback and ghost ToolGroup (MIT).
// See apps/desktop/THIRD_PARTY_NOTICES.md. Radix owns disclosure and keyboard behavior.
import * as Collapsible from "@radix-ui/react-collapsible";
import { useScrollLock, type ToolCallMessagePartStatus } from "@assistant-ui/react";
import { AlertCircle, Check, ChevronDown, CircleMinus, Loader, XCircle } from "lucide-react";
import { useRef, type ReactNode } from "react";

export function AssistantTool({ label, status, result, resultKind }: {
  label: string;
  status: ToolCallMessagePartStatus;
  result?: string;
  resultKind?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const lockScroll = useScrollLock(ref, 0);
  const cancelled = status.type === "incomplete" && status.reason === "cancelled";
  const Icon = status.type === "running" ? Loader : status.type === "requires-action" ? AlertCircle : cancelled ? CircleMinus : status.type === "incomplete" ? XCircle : Check;
  return (
    <Collapsible.Root ref={ref} className="aui-tool-fallback-root" data-result-kind={resultKind} data-status={cancelled ? "cancelled" : status.type} onOpenChange={lockScroll}>
      <Collapsible.Trigger className="aui-tool-fallback-trigger">
        <Icon className={status.type === "running" ? "spin" : undefined} aria-hidden />
        <span>{label}</span>
        <ChevronDown className="aui-tool-chevron" aria-hidden />
      </Collapsible.Trigger>
      <Collapsible.Content className="aui-tool-fallback-content">
        {result !== undefined && <div className="aui-tool-result">{result}</div>}
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

export function AssistantToolGroup({ label, active, children }: { label: string; active: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const lockScroll = useScrollLock(ref, 0);
  return (
    <Collapsible.Root ref={ref} className="aui-tool-group-root" data-variant="ghost" onOpenChange={lockScroll}>
      <Collapsible.Trigger className="aui-tool-group-trigger">
        {active && <Loader className="spin" aria-hidden />}
        <span>{label}</span>
        <ChevronDown className="aui-tool-chevron" aria-hidden />
      </Collapsible.Trigger>
      <Collapsible.Content className="aui-tool-group-content">{children}</Collapsible.Content>
    </Collapsible.Root>
  );
}
