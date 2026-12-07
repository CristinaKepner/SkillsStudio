import { useState } from "react";
import { Box, Group, PanelLeftClose, Search } from "lucide-react";
import { CATEGORIES, NODE_DEFS } from "@dx/contracts";
import { addGroup, addNode } from "../actions";
import { l10n, t } from "../i18n";
import { useStore } from "../store";
import { GROUP_ITEM, NODE_MIME, useCanvasCenter } from "./CanvasArea";
import { NODE_ICONS } from "./icons";
import { NodeHover } from "./NodeInfo";

/** Single-line, monochrome library item. No colored tile, no "free" chip; the name and a 14px icon carry it. */

/**
 * Every node the MVP has, by category, by name only: hovering one opens its card (what it does, its ports and the
 * data they carry). Click to add in the middle of the view, or drag onto the canvas.
 */
export function Library() {
  const [q, setQ] = useState("");
  const set = useStore((s) => s.set);
  useStore((s) => s.lang);
  const center = useCanvasCenter();
  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  return (
    <aside className="library">
      <div className="panel-head">
        <span style={{ fontWeight: 500, flex: 1 }}>{t("lib.title")}</span>
        <button className="ib" title={t("title.library")} onClick={() => set({ libraryOpen: false })}>
          <PanelLeftClose />
        </button>
      </div>
      <label className="search">
        <Search />
        <input id="library-search" value={q} placeholder={t("lib.search")} onChange={(e) => setQ(e.target.value)} />
      </label>
      <div className="lib-groups">
        {CATEGORIES.map((c) => {
          // A retired node stays in the projects that have it, but isn't offered for new work.
          const defs = NODE_DEFS.filter((d) => d.category === c.id && !d.retired && (!q || match(d.title.en) || match(d.title.zh) || match(d.id) || match(d.description.en) || match(d.description.zh)));
          if (!defs.length) return null;
          return (
            <div className="lib-group" key={c.id}>
              <div className="label">{l10n(c.title)}</div>
              {defs.map((d) => (
                <NodeHover key={d.id} def={d} context="library">
                  <button
                    className="lib-item"
                    draggable
                    data-node-type={d.id}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(NODE_MIME, d.id);
                      e.dataTransfer.effectAllowed = "copy";
                    }}
                    onClick={() => void addNode(d.id, center())}
                  >
                    <LibIcon icon={d.icon} />
                    <span className="name grow">{l10n(d.title)}</span>
                  </button>
                </NodeHover>
              ))}
            </div>
          );
        })}
        {(!q || match(t("group.libTitle")) || match("group")) && (
          <div className="lib-group">
            <div className="label">{t("lib.canvas")}</div>
            <button
              className="lib-item"
              draggable
              data-node-type={GROUP_ITEM}
              title={t("group.libTip")}
              onDragStart={(e) => {
                e.dataTransfer.setData(NODE_MIME, GROUP_ITEM);
                e.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => {
                const c = center();
                void addGroup({ x: c.x - 128, y: c.y - 80 });
              }}
            >
              <span className="lib-icon">
                <Group />
              </span>
              <span className="name grow">{t("group.libTitle")}</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

/** 14px monochrome icon for a library row. */
function LibIcon({ icon }: { icon: string }) {
  const I = NODE_ICONS[icon] ?? Box;
  return (
    <span className="lib-icon">
      <I />
    </span>
  );
}
