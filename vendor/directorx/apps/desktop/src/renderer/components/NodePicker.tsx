import * as Popover from "@radix-ui/react-popover";
import { Search } from "lucide-react";
import { createContext, useContext, useId, useMemo, useState } from "react";
import { createConnectedNode } from "../actions";
import { l10n, t } from "../i18n";
import { nodeCreationOptions, type NodeCreationLink } from "../nodeCreation";
import { useStore } from "../store";
import { NODE_ICONS } from "./icons";

export type NodePickerTarget = { screen: { x: number; y: number }; position: { x: number; y: number }; link?: NodeCreationLink };
export const NodeCreationContext = createContext<((link: NodeCreationLink) => void) | null>(null);
export const useNodeCreation = () => useContext(NodeCreationContext);

export function NodePicker({ target, onClose }: { target: NodePickerTarget; onClose: () => void }) {
  const view = useStore((state) => state.view)!;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [saving, setSaving] = useState(false);
  const id = useId();
  const options = useMemo(() => nodeCreationOptions(view, target.link).filter(({ def, portLabel }) => !query.trim() || [def.id, def.title.en, def.title.zh, portLabel?.en, portLabel?.zh].some((text) => text?.toLowerCase().includes(query.trim().toLowerCase()))), [view, target.link, query]);
  const pick = async (index: number) => {
    const option = options[index];
    if (!option || saving) return;
    setSaving(true);
    const created = await createConnectedNode(option, target.position, target.link);
    if (created) onClose();
    else setSaving(false);
  };
  const label = t(target.link?.direction === "downstream" ? "canvas.addDownstream" : target.link ? "canvas.addUpstream" : "canvas.addNode");
  return (
    <Popover.Root open onOpenChange={(open) => !open && onClose()}>
      <Popover.Anchor className="node-picker-anchor" style={{ left: target.screen.x, top: target.screen.y }} />
      <Popover.Portal>
        <Popover.Content className="node-picker" side="right" align="start" sideOffset={6} collisionPadding={12} aria-label={label} onCloseAutoFocus={(event) => event.preventDefault()}>
          <label className="node-picker-search">
            <Search aria-hidden />
            <input autoFocus role="combobox" aria-label={label} aria-expanded="true" aria-controls={id} aria-activedescendant={options.length ? `${id}-${active}` : undefined} placeholder={label} value={query} disabled={saving} onChange={(event) => { setQuery(event.target.value); setActive(0); }} onKeyDown={(event) => {
              if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const next = Math.max(0, Math.min(options.length - 1, active + (event.key === "ArrowDown" ? 1 : -1)));
                setActive(next);
                document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: "nearest" });
              }
              if (event.key === "Enter") { event.preventDefault(); void pick(active); }
            }} />
          </label>
          <div className="node-picker-options" role="listbox" id={id} aria-label={label} aria-busy={saving}>
            {options.map((option, index) => {
              const Icon = NODE_ICONS[option.def.icon];
              return <button type="button" role="option" aria-selected={active === index} id={`${id}-${index}`} key={`${option.def.id}:${option.port ?? ""}`} data-node-type={option.def.id} data-port={option.port} disabled={saving} onPointerMove={() => setActive(index)} onClick={() => void pick(index)}>
                {Icon && <Icon aria-hidden />}
                <span>{l10n(option.def.title)}</span>
                {option.portLabel && <span className="node-picker-port">{l10n(option.portLabel)}</span>}
              </button>;
            })}
            {options.length === 0 && <p>{t("canvas.noCompatibleNodes")}</p>}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
