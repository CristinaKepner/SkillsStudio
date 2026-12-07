import { useRef, useState, type ReactNode } from "react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { Info, MousePointerClick, Move } from "lucide-react";
import { type NodeDef, type PortDef } from "@dx/contracts";
import { l10n, t } from "../i18n";

/**
 * Details on demand: the interface shows names and values, and a node's description, its ports and the data they
 * carry, or a setting's help, open on hover or focus. Motion follows the M0 tokens (tokens.css).
 */

/** What running a node costs, and where, in a line a person can read (mcp-server's costOf says it to the Director). */
function costLine(d: NodeDef): string {
  if (d.exec !== "api") return t("info.cost.local");
  switch (d.capability) {
    case "image.generate":
      return t("info.cost.image");
    case "vision.describe":
      return t("info.cost.vision");
    case "speech.generate":
    case "voice.create":
      return t("info.cost.speech");
    case "speech.transcribe":
      return t("info.cost.transcribe");
    default:
      return t("info.cost.video");
  }
}

/** Connection hints use the person's labels, not contract field names or schema notation. */
function Port({ p }: { p: PortDef }) {
  return (
    <div className="nc-row">
      <span className="nc-pl">{l10n(p.label)}</span>
      {p.mult !== "1" && <span className="nc-mult">{t(`info.mult.${p.mult === "?" ? "opt" : p.mult === "*" ? "many" : "plus"}`)}</span>}
    </div>
  );
}

export function NodeCardInfo({ def, context }: { def: NodeDef; context: "library" | "inspector" }) {
  return (
    <div className="ncard" data-node-card={def.id}>
      <div className="nc-head"><span className="nc-title">{l10n(def.title)}</span></div>
      <p className="nc-about">{l10n(def.detail)}</p>
      <div className="nc-schema">
        {def.inputs.length > 0 && (
          <>
            <span className="label">{t("info.inputs")}</span>
            {def.inputs.map((p) => <Port key={p.name} p={p} />)}
          </>
        )}
        {def.outputs.length > 0 && (
          <>
            <span className="label">{t("info.output")}</span>
            {def.outputs.map((p) => <Port key={p.name} p={p} />)}
          </>
        )}
      </div>
      <div className="nc-foot">
        <span>{costLine(def)}</span>
        {context === "library" && (
          <span className="nc-how">
            <MousePointerClick />{t("info.click")}
            <Move />{t("info.drag")}
          </span>
        )}
      </div>
    </div>
  );
}

/** The node's card, on hover or focus of what it wraps. */
export function NodeHover({ def, side = "right", context, children }: { def: NodeDef; side?: "right" | "left"; context: "library" | "inspector"; children: ReactNode }) {
  return (
    <Tooltip.Root delayDuration={380}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="pop node-pop" side={side} align="start" sideOffset={10} collisionPadding={12}>
          <NodeCardInfo def={def} context={context} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** A setting's help, or any note worth having but not worth showing all the time: an ⓘ that opens it. */
export function Hint({ text, side = "left" }: { text: string | null | undefined; side?: "left" | "right" | "top" | "bottom" }) {
  const ref = useRef<HTMLButtonElement>(null);
  const [offset, setOffset] = useState(8);
  if (!text) return null;
  // On the left, a hint opens beside the panel it sits in (over the canvas), so it never covers what it explains.
  const place = (open: boolean) => {
    const host = open && side === "left" ? ref.current?.closest(".side") : null;
    if (host && ref.current) setOffset(Math.round(ref.current.getBoundingClientRect().left - host.getBoundingClientRect().left) + 10);
  };
  return (
    <Tooltip.Root delayDuration={160} onOpenChange={place}>
      <Tooltip.Trigger asChild>
        <button ref={ref} type="button" className="hint-i" aria-label={text}>
          <Info />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="pop tip" side={side} align="center" sideOffset={offset} collisionPadding={12}>
          {text}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** Any element with a short tooltip, in place of the browser's own. */
export function Tip({ text, side = "bottom", children }: { text: string; side?: "left" | "right" | "top" | "bottom"; children: ReactNode }) {
  return (
    <Tooltip.Root delayDuration={420}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="pop tip short" side={side} sideOffset={6} collisionPadding={12}>
          {text}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export const TipProvider = Tooltip.Provider;
