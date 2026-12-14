import { memo, useEffect, useState } from "react";
import { Handle, NodeResizer, Position, useReactFlow, useUpdateNodeInternals, type NodeProps } from "@xyflow/react";
import { ChevronsDownUp, ChevronsUpDown, Ungroup } from "lucide-react";
import type { GroupView } from "@dx/contracts";
import { redrawCanvas, resizeGroup, setGroup, ungroup } from "../actions";
import { portsOf, type GroupPort } from "../groups";
import { t } from "../i18n";
import { useStore } from "../store";

/**
 * A group on the canvas (r42): expanded, a neutral panel its nodes sit on, dragged by its
 * header and resized from its edges; collapsed, one card standing for its nodes, with a row and a handle for each of
 * their inputs and outputs it passes through.
 */
function GroupNodeImpl({ id }: NodeProps) {
  const g = useStore((s) => s.view?.groups.find((x) => x.id === id));
  if (!g) return null;
  return g.collapsed ? <GroupCard g={g} /> : <GroupPanel g={g} />;
}
export const GroupNode = memo(GroupNodeImpl);

function GroupPanel({ g }: { g: GroupView }) {
  const rf = useReactFlow();
  return (
    <div className="grp" data-group={g.id}>
      <NodeResizer
        minWidth={200}
        minHeight={120}
        lineClassName="grp-line"
        handleClassName="grp-handle"
        onResizeEnd={(_e, r) => {
          // The nodes whose centre now lies on the panel are on it; the others have left it.
          const inside = (id: string) => {
            const n = rf.getInternalNode(id);
            if (!n || n.type === "panel") return false;
            const p = n.internals.positionAbsolute;
            const cx = p.x + (n.measured.width ?? 224) / 2;
            const cy = p.y + (n.measured.height ?? 120) / 2;
            return cx >= r.x && cx <= r.x + r.width && cy >= r.y && cy <= r.y + r.height;
          };
          const view = useStore.getState().view;
          if (!view) return;
          const join = view.nodes.filter((n) => !n.group && inside(n.id)).map((n) => n.id);
          const leave = g.members.filter((m) => !inside(m));
          // A press on an edge that changed nothing is no step at all.
          const same = Math.round(r.x) === Math.round(g.position.x) && Math.round(r.y) === Math.round(g.position.y) && Math.round(r.width) === Math.round(g.size.width) && Math.round(r.height) === Math.round(g.size.height);
          if (same && !join.length && !leave.length) return;
          void resizeGroup(g.id, r, join, leave).then((done) => {
            if (!done) redrawCanvas();
          });
        }}
      />
      <GroupHead g={g} />
    </div>
  );
}

function GroupHead({ g }: { g: GroupView }) {
  const [naming, setNaming] = useState(false);
  const commit = (v: string) => {
    setNaming(false);
    if (v.trim() !== g.title) void setGroup(g.id, { title: v.trim().slice(0, 80) });
  };
  return (
    <div className="grp-head">
      {naming ? (
        <input
          className="grp-name-input nodrag"
          autoFocus
          defaultValue={g.title}
          placeholder={t("group.untitled")}
          maxLength={80}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            if (e.key === "Escape") setNaming(false);
          }}
        />
      ) : (
        <span className="grp-name" title={t("group.renameTip")} onDoubleClick={() => setNaming(true)}>
          {g.title || <span className="grp-untitled">{t("group.untitled")}</span>}
        </span>
      )}
      <span className="grp-count">{t("group.count", { n: g.members.length })}</span>
      {/* Beside the name, where a node next to the panel rarely covers them. */}
      <button className="ib xs nodrag" data-testid="group-collapse" title={g.collapsed ? t("group.expand") : t("group.collapse")} onClick={() => void setGroup(g.id, { collapsed: !g.collapsed })}>
        {g.collapsed ? <ChevronsUpDown /> : <ChevronsDownUp />}
      </button>
      {!g.collapsed && (
        <button className="ib xs nodrag" data-testid="group-ungroup" title={t("group.ungroup")} onClick={() => void ungroup(g.id)}>
          <Ungroup />
        </button>
      )}
    </div>
  );
}

/** The collapsed card: the group's name, its node count, and a row with a handle for each port it passes through. */
function GroupCard({ g }: { g: GroupView }) {
  const view = useStore((s) => s.view);
  const update = useUpdateNodeInternals();
  const ports = view ? portsOf(view, g) : { inputs: [], outputs: [] };
  const key = [...ports.inputs, ...ports.outputs].map((p) => p.handle).join(",");
  // React Flow measures handles once; new rows mean new handles to measure.
  useEffect(() => update(g.id), [key, g.id, update]);
  const row = (p: GroupPort, dir: "in" | "out") => (
    <div className={`gp ${dir} ${p.needs ? "needs" : ""}`} key={p.handle} data-handle={p.handle}>
      {dir === "in" && <Handle type="target" position={Position.Left} id={p.handle} />}
      <span className="gp-l" title={`${p.label} · ${p.sub}`}>
        {p.label}
      </span>
      <span className="gp-s">{p.needs ? t("group.needs", { port: p.sub }) : p.sub}</span>
      {dir === "out" && <Handle type="source" position={Position.Right} id={p.handle} />}
    </div>
  );
  return (
    <div className="grp-card" data-group={g.id}>
      <GroupHead g={g} />
      <div className="gp-list">
        {ports.inputs.length > 0 && <span className="gp-k">{t("group.inputs")}</span>}
        {ports.inputs.map((p) => row(p, "in"))}
        {ports.outputs.length > 0 && <span className="gp-k">{t("group.outputs")}</span>}
        {ports.outputs.map((p) => row(p, "out"))}
        {!ports.inputs.length && !ports.outputs.length && <span className="gp-none">{t("group.noPorts")}</span>}
      </div>
    </div>
  );
}
