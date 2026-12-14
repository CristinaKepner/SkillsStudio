import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent as ReactMouseEvent } from "react";
import {
  applyEdgeChanges,
  applyNodeChanges,
  Background,
  BackgroundVariant,
  NodeToolbar,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  useViewport,
  type Connection,
  type Edge,
  type EdgeChange,
  type FinalConnectionState,
  type Node,
  type NodeChange,
  type OnBeforeDelete,
} from "@xyflow/react";
import { ChevronRight, Clapperboard, Group, ImagePlus, LayoutGrid, Maximize, Minus, Plus, Rows3 } from "lucide-react";
import { getNodeDef, portAccepts, type CanvasView } from "@dx/contracts";
import { addGroup, addNode, addSegmentFor, connect, groupNodes, importGrants, moveNodes, redrawCanvas, removeElements, ungroup, type Box } from "../actions";
import { dx } from "../bridge";
import { fromHandle, groupAt, routeEdge } from "../groups";
import { t } from "../i18n";
import { useStore } from "../store";
import { GroupNode } from "./GroupNode";
import { markCanvasOpened, NodeCard } from "./NodeCard";
import { laneAt, laneTakes } from "./Timeline";
import { TypedEdge } from "./TypedEdge";
import { NodeCreationContext, NodePicker, type NodePickerTarget } from "./NodePicker";
import type { NodeCreationLink } from "../nodeCreation";

const nodeTypes = { dx: NodeCard, panel: GroupNode };
const edgeTypes = { dx: TypedEdge };
/** The library drags node types with this type; files arrive as "Files". A group is dragged as GROUP_ITEM. */
export const NODE_MIME = "application/x-dx-node";
export const GROUP_ITEM = "group";

const pointOf = (e: MouseEvent | TouchEvent) => ("changedTouches" in e ? e.changedTouches[0]! : e);

const outType = (v: CanvasView, id: string) => {
  const n = v.nodes.find((x) => x.id === id);
  return n ? getNodeDef(n.type)?.outputs[0]?.type : undefined;
};

/** A node or a collapsed card as React Flow draws it: a group's members ride on its panel, at places relative to it. */
function drawn(view: CanvasView, prev: Map<string, Node>, sel: string | null): Node[] {
  const out: Node[] = [];
  const groups = new Map(view.groups.map((g) => [g.id, g]));
  // Panels first: React Flow draws a parent before its children, and they sit behind every node.
  for (const g of view.groups) {
    const p = prev.get(g.id);
    // Where React Flow has it while it is dragged or resized; otherwise where the core says.
    const live = !!(p?.dragging || p?.resizing);
    const width = live && p?.width ? p.width : g.size.width;
    const height = live && p?.height ? p.height : g.size.height;
    out.push({
      ...(p ?? {}),
      id: g.id,
      type: "panel",
      position: live ? p!.position : g.position,
      data: {},
      dragHandle: g.collapsed ? undefined : ".grp-head",
      // An open panel is never selected (only its header and edges take the pointer); a folded card can be.
      selectable: g.collapsed,
      selected: g.collapsed ? !!p?.selected : false,
      className: g.collapsed ? "grp-collapsed" : "grp-open",
      // Clicks on an open panel's empty area go through to the canvas (React Flow sets pointer-events on every node).
      ...(g.collapsed ? { style: undefined, width: undefined, height: undefined } : { style: { width, height, pointerEvents: "none" }, width, height }),
    } as Node);
  }
  for (const n of view.nodes) {
    const g = n.group ? groups.get(n.group) : undefined;
    const p = prev.get(n.id);
    const rel = g ? { x: n.position.x - g.position.x, y: n.position.y - g.position.y } : n.position;
    // A node keeps where React Flow has it while it is dragged, or when it already is where the core says.
    const keep = p && (p.dragging || (p.position.x === rel.x && p.position.y === rel.y && (p.parentId ?? null) === (g?.id ?? null)));
    out.push({
      ...(p ?? { data: {} }),
      id: n.id,
      type: "dx",
      position: keep ? p!.position : rel,
      ...(g ? { parentId: g.id } : { parentId: undefined }),
      hidden: !!g?.collapsed,
      // The whole resting card moves. Only active editors and actual controls opt out with nodrag.
      dragHandle: undefined,
      // A node folded into its group's card is no longer selected (it can't be seen, so it can't be dragged or deleted).
      ...(g?.collapsed ? { selected: false } : p ? {} : { selected: n.id === sel }),
    } as Node);
  }
  return out;
}

/**
 * The canvas. React Flow draws it, but the graph is the core's: nodes, wires and groups come from the projection,
 * and every change (add, wire, move, group, delete) is a typed command; the next projection redraws it. Local
 * state only holds what React Flow needs between commits (drag positions, selection, measured sizes).
 *
 * Wires rest faint; selecting nodes brings their own wires and neighbouring titles forward
 * (r42). A click on empty canvas clears the selection, and with it the focus.
 */
export function CanvasArea() {
  useState(markCanvasOpened);
  const view = useStore((s) => s.view)!;
  const inStage = useStore((s) => s.stageFocus !== null);
  // Fit an existing project on open, not the first node created at a deliberate pointer position.
  const [fitInitial] = useState(() => view.nodes.length > 0 || view.groups.length > 0);
  const theme = useStore((s) => s.theme);
  const rf = useReactFlow();
  const [nodes, setNodes] = useState<Node[]>(() => drawn(view, new Map(), useStore.getState().selected));
  const [edges, setEdges] = useState<Edge[]>([]);
  const [dropping, setDropping] = useState(false);
  const [picker, setPicker] = useState<NodePickerTarget | null>(null);
  const depth = useRef(0);

  const redraw = useStore((s) => s.canvasRedraw);
  useEffect(() => {
    const s = useStore.getState();
    // The inspector's node folded into a card: it lets go of it.
    const folded = new Set(view.groups.filter((g) => g.collapsed).map((g) => g.id));
    if (s.selected && folded.has(view.nodes.find((n) => n.id === s.selected)?.group ?? "")) s.set({ selected: null, panel: s.panel === "inspector" ? null : s.panel });
    const sel = useStore.getState().selected;
    setNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      // A node just added and selected takes the selection from the others.
      const fresh = view.nodes.some((n) => !byId.has(n.id) && n.id === sel);
      const next = drawn(view, byId, sel);
      return fresh ? next.map((n) => (n.id !== sel && n.selected ? { ...n, selected: false } : n)) : next;
    });
  }, [view.nodes, view.groups, redraw]);

  // A node selected elsewhere (a segment clicked on the timeline) is selected here too, so its wires come forward.
  const picked = useStore((s) => s.selected);
  useEffect(() => {
    if (!picked) return;
    setNodes((ns) => {
      const on = ns.filter((n) => n.selected);
      if (on.some((n) => n.id === picked) || !ns.some((n) => n.id === picked && !n.hidden)) return ns;
      return ns.map((n) => (n.id === picked ? { ...n, selected: true } : n.selected ? { ...n, selected: false } : n));
    });
    setEdges((es) => (es.some((e) => e.selected) ? es.map((e) => (e.selected ? { ...e, selected: false } : e)) : es));
  }, [picked]);

  useEffect(() => {
    setEdges((prev) => {
      const sel = new Set(prev.filter((e) => e.selected).map((e) => e.id));
      return view.edges.flatMap((e) => {
        const r = routeEdge(view, e);
        return r ? [{ ...r, type: "dx", data: { type: outType(view, e.source), port: e.targetPort }, selected: sel.has(e.id) }] : [];
      });
    });
  }, [view.edges, view.nodes, view.groups]);

  // The focus: what is selected, the nodes one wire away, and the wires between them.
  const selNodes = nodes.filter((n) => n.selected).map((n) => n.id);
  const selEdges = edges.filter((e) => e.selected).map((e) => e.id);
  const focusKey = `${selNodes.join()}|${selEdges.join()}`;
  const focus = useMemo(() => {
    const on = new Set(selNodes);
    const near = new Set<string>();
    const wires = new Set<string>();
    for (const e of edges)
      if (on.has(e.source) || on.has(e.target) || selEdges.includes(e.id)) {
        wires.add(e.id);
        near.add(e.source);
        near.add(e.target);
      }
    for (const id of on) near.delete(id);
    return { near, wires };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusKey, edges]);
  const shownNodes = useMemo(() => nodes.map((n) => (focus.near.has(n.id) ? { ...n, className: `${n.className ?? ""} nb`.trim() } : n)), [nodes, focus]);
  // Focused wires are drawn last, over the other wires but still under the cards they cross.
  const shownEdges = useMemo(() => {
    const out = edges.map((e) => ({ ...e, className: focus.wires.has(e.id) ? "focus" : "rest" }));
    return [...out.filter((e) => e.className === "rest"), ...out.filter((e) => e.className === "focus")];
  }, [edges, focus]);

  // Deletions go through the core: React Flow never removes anything itself. A collapsed group's card ungroups.
  const onNodesChange = useCallback((c: NodeChange[]) => setNodes((ns) => applyNodeChanges(c.filter((x) => x.type !== "remove"), ns)), []);
  const onEdgesChange = useCallback((c: EdgeChange[]) => setEdges((es) => applyEdgeChanges(c.filter((x) => x.type !== "remove"), es)), []);
  // React Flow adds a removed card's own nodes and every wire touching what goes: only what was selected is meant (a
  // node's wires go with it in the core).
  const onBeforeDelete: OnBeforeDelete = useCallback(async ({ nodes: ns, edges: es }) => {
    // The canvas stays mounted behind the stage. Its document-level key listener
    // must never delete the hidden canvas selection, including a queued key event.
    if (useStore.getState().stageFocus) return false;
    const groups = new Set(useStore.getState().view?.groups.map((g) => g.id));
    const picked = ns.filter((n) => n.selected && !n.hidden);
    await removeElements(
      picked.filter((n) => !groups.has(n.id)).map((n) => n.id),
      es.filter((e) => e.selected).map((e) => e.id),
    );
    for (const n of picked.filter((x) => groups.has(x.id))) await ungroup(n.id);
    return false;
  }, []);

  // A wire to or from a collapsed card names the node and port behind the handle.
  const ends = (c: { source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }) => {
    const s = fromHandle(c.sourceHandle);
    const tg = fromHandle(c.targetHandle);
    return { source: s?.nodeId ?? c.source, target: tg?.nodeId ?? c.target, port: tg?.port ?? undefined };
  };
  const isValidConnection = useCallback((c: Connection | Edge) => {
    const v = useStore.getState().view;
    if (!v) return false;
    const { source, target, port } = ends(c);
    if (source === target) return false;
    const from = outType(v, source);
    const def = getNodeDef(v.nodes.find((n) => n.id === target)?.type ?? "");
    return !!from && !!def && def.inputs.some((p) => (!port || p.name === port) && portAccepts(p, from));
  }, []);

  const onConnect = useCallback((c: Connection) => {
    const { source, target, port } = ends(c);
    void connect(source, target, port);
  }, []);
  // A wire dropped anywhere on a node (not only on its handle) connects to it; the core picks the input.
  const onConnectEnd = useCallback((e: MouseEvent | TouchEvent, s: FinalConnectionState) => {
    if (s.isValid || !s.fromNode) return;
    const pt = "changedTouches" in e ? e.changedTouches[0]! : e;
    const hit = document.elementFromPoint(pt.clientX, pt.clientY);
    const el = hit?.closest(".react-flow__node");
    const other = el?.getAttribute("data-id");
    const from = fromHandle(s.fromHandle?.id);
    const self = from?.nodeId ?? s.fromNode.id;
    if (!other) {
      if (!hit?.closest(".react-flow__pane")) return;
      const rect = hit.closest(".canvas")!.getBoundingClientRect();
      setPicker({ screen: { x: pt.clientX - rect.left, y: pt.clientY - rect.top }, position: rf.screenToFlowPosition({ x: pt.clientX, y: pt.clientY }), link: { nodeId: self, direction: s.fromHandle?.type === "target" ? "upstream" : "downstream", port: from?.port ?? undefined } });
      return;
    }
    if (other === s.fromNode.id || el?.classList.contains("react-flow__node-panel")) return;
    const candidate = s.fromHandle?.type === "target" ? { source: other, target: self, targetHandle: s.fromHandle.id } : { source: self, target: other };
    if (!isValidConnection(candidate as Connection)) return;
    if (s.fromHandle?.type === "target") void connect(other, self, from?.port ?? undefined);
    else void connect(self, other);
  }, [rf, isValidConnection]);

  const openNodePicker = useCallback((link: NodeCreationLink) => {
    const node = rf.getInternalNode(link.nodeId);
    if (!node) return;
    const anchor = node.internals.positionAbsolute;
    const width = node.measured.width ?? 264;
    const position = { x: link.direction === "downstream" ? anchor.x + width + 80 : anchor.x - 360, y: anchor.y };
    const screen = rf.flowToScreenPosition({ x: link.direction === "downstream" ? anchor.x + width : anchor.x, y: anchor.y + (node.measured.height ?? 120) / 2 });
    const rect = document.querySelector(".canvas")!.getBoundingClientRect();
    setPicker({ screen: { x: screen.x - rect.left, y: screen.y - rect.top }, position, link });
  }, [rf]);

  // A node dragged down over a timeline track lights it up: dropped there, it gets a segment instead of moving.
  const onNodeDrag = useCallback((e: MouseEvent | TouchEvent, n: Node) => {
    const s = useStore.getState();
    const pt = pointOf(e);
    const lane = n.type === "dx" ? laneAt(pt.clientX, pt.clientY) : null;
    const out = outType(s.view!, n.id);
    const media = lane && ["Video", "Image", "Audio"].includes(out ?? "") && laneTakes(lane.media, out as "Image") ? lane.trackId : null;
    if (media !== s.dropTrack) s.set({ dropTrack: media });
  }, []);

  const onNodeDragStop = useCallback(
    (e: MouseEvent | TouchEvent, n: Node, moved: Node[]) => {
      const s = useStore.getState();
      const v = s.view;
      if (!v) return;
      if (s.dropTrack) s.set({ dropTrack: null });
      // Onto a timeline track: a segment for it there; the node itself goes back where it was.
      const pt = pointOf(e);
      const lane = n.type === "dx" ? laneAt(pt.clientX, pt.clientY) : null;
      const out = outType(v, n.id);
      if (lane && moved.length === 1 && ["Video", "Image", "Audio"].includes(out ?? "") && laneTakes(lane.media, out as "Image")) {
        // Under the source's card as it was before the drag: the core still has it there.
        const cur = v.nodes.find((x) => x.id === n.id)!;
        const tall = rf.getInternalNode(n.id)?.measured.height ?? 200;
        setNodes((ns) => drawn(v, new Map(ns.filter((x) => x.id !== n.id).map((x) => [x.id, x])), null));
        void addSegmentFor(n.id, lane.trackId, lane.timeUs, { x: cur.position.x, y: cur.position.y + tall + 40 });
        return;
      }
      // Everything dragged, in one step: panels and cards (their nodes move with them in the core), and nodes, each
      // landing on the group under it, or on none. A node's place is where the drag left it: relative to its panel,
      // whose place hasn't changed.
      const groups = moved.flatMap((m) => {
        const g = m.type === "panel" ? v.groups.find((x) => x.id === m.id) : undefined;
        return g && (Math.round(g.position.x) !== Math.round(m.position.x) || Math.round(g.position.y) !== Math.round(m.position.y)) ? [{ id: g.id, x: m.position.x, y: m.position.y }] : [];
      });
      const changes = moved.flatMap((m) => {
        const cur = m.type === "dx" ? v.nodes.find((x) => x.id === m.id) : undefined;
        const internal = rf.getInternalNode(m.id);
        if (!cur || !internal) return [];
        const parent = m.parentId ? rf.getInternalNode(m.parentId)?.internals.positionAbsolute : undefined;
        const at = parent ? { x: parent.x + m.position.x, y: parent.y + m.position.y } : m.position;
        const box: Box = { id: m.id, x: at.x, y: at.y, width: internal.measured.width ?? 224, height: internal.measured.height ?? 120 };
        const group = groupAt(v, box);
        const movedIt = Math.round(cur.position.x) !== Math.round(at.x) || Math.round(cur.position.y) !== Math.round(at.y);
        if (!movedIt && group === cur.group) return [];
        return [{ id: m.id, x: at.x, y: at.y, ...(group !== cur.group ? { group } : {}) }];
      });
      if (!changes.length && !groups.length) return;
      void moveNodes(changes, groups).then((done) => {
        if (!done) redrawCanvas();
      });
    },
    [rf],
  );

  const onSelectionChange = useCallback(({ nodes: sel }: { nodes: Node[] }) => {
    const s = useStore.getState();
    // A collapsed card focuses its wires, but has no inspector of its own.
    const real = sel.filter((x) => x.type === "dx");
    const id = real.length === 1 && sel.length === 1 ? real[0]!.id : null;
    if (id === s.selected) return;
    if (id) s.set({ selected: id });
    else s.set({ selected: null, panel: s.panel === "inspector" ? null : s.panel });
  }, []);

  // Shut with its ×, the inspector opens again on a click on the node still selected (its selection doesn't change).
  const onNodeClick = useCallback((event: ReactMouseEvent, n: Node) => {
    const s = useStore.getState();
    if (n.type !== "dx" || event.metaKey || event.shiftKey) return;
    s.set({ selected: n.id, panel: s.panel === "director" ? "director" : "inspector" });
  }, []);

  // A group's own nodes left selected would be dragged twice with it (by the panel, and as a selection): pressing a
  // panel's header, or grouping, lets go of the selection first.
  const letGo = useCallback(() => {
    setNodes((ns) => (ns.some((n) => n.selected) ? ns.map((n) => (n.selected ? { ...n, selected: false } : n)) : ns));
    const s = useStore.getState();
    if (s.selected) s.set({ selected: null, panel: s.panel === "inspector" ? null : s.panel });
  }, []);
  const group = useCallback(
    async (boxes: Box[]) => {
      if (!boxes.length) return;
      letGo();
      await groupNodes(boxes);
    },
    [letGo],
  );
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest?.(".react-flow__node-panel .grp-head:not(.nodrag)") && !(e.target as Element).closest(".nodrag")) letGo();
    };
    window.addEventListener("pointerdown", onDown, true);
    return () => window.removeEventListener("pointerdown", onDown, true);
  }, [letGo]);

  // ⌘G groups the selected nodes; ⇧⌘G takes the selection's group (or a selected collapsed card) apart.
  const selectedBoxes = useCallback((): Box[] => {
    return rf
      .getNodes()
      .filter((n) => n.selected && n.type === "dx" && !n.hidden)
      .flatMap((n) => {
        const i = rf.getInternalNode(n.id);
        return i ? [{ id: n.id, x: i.internals.positionAbsolute.x, y: i.internals.positionAbsolute.y, width: i.measured.width ?? 224, height: i.measured.height ?? 120 }] : [];
      });
  }, [rf]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (useStore.getState().stageFocus) return;
      if (!e.metaKey || e.key.toLowerCase() !== "g") return;
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable)) return;
      e.preventDefault();
      const v = useStore.getState().view;
      if (!v) return;
      if (e.shiftKey) {
        const picked = rf.getNodes().filter((n) => n.selected);
        const ids = new Set(picked.map((n) => (n.type === "panel" ? n.id : v.nodes.find((x) => x.id === n.id)?.group)).filter(Boolean) as string[]);
        for (const id of ids) void ungroup(id);
        return;
      }
      const boxes = selectedBoxes().filter((b) => !v.nodes.find((x) => x.id === b.id)?.group);
      if (boxes.length) void group(boxes);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rf, selectedBoxes, group]);
  const loose = shownNodes.filter((n) => n.selected && n.type === "dx" && !view.nodes.find((x) => x.id === n.id)?.group).map((n) => n.id);

  const dropKind = (e: DragEvent) => (e.dataTransfer.types.includes(NODE_MIME) ? "node" : e.dataTransfer.types.includes("Files") ? "files" : null);
  const onDragOver = (e: DragEvent) => {
    if (!dropKind(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  const onDragEnter = (e: DragEvent) => {
    if (dropKind(e) !== "files") return;
    depth.current++;
    setDropping(true);
  };
  const onDragLeave = (e: DragEvent) => {
    if (dropKind(e) !== "files") return;
    depth.current = Math.max(0, depth.current - 1);
    if (!depth.current) setDropping(false);
  };
  const onDrop = async (e: DragEvent) => {
    const kind = dropKind(e);
    if (!kind) return;
    e.preventDefault();
    depth.current = 0;
    setDropping(false);
    const at = rf.screenToFlowPosition({ x: e.clientX, y: e.clientY });
    // Dropped on an open panel, a new node is on it.
    const onto = (x: number, y: number, width: number) => groupAt(view, { x, y, width, height: 120 }) ?? undefined;
    if (kind === "node") {
      const type = e.dataTransfer.getData(NODE_MIME);
      if (type === GROUP_ITEM) {
        await addGroup({ x: at.x - 240, y: at.y - 20 });
        return;
      }
      const w = getNodeDef(type)?.category === "generate" ? 272 : 224;
      const group = onto(at.x - w / 2, at.y - 16, w);
      await addNode(type, { x: at.x - w / 2, y: at.y - 16 }, group ? { group } : {});
      return;
    }
    const grants = await dx().files.grantDropped(Array.from(e.dataTransfer.files));
    await importGrants(grants, { x: at.x - 112, y: at.y - 16 }, undefined, onto(at.x - 112, at.y - 16, 224));
  };

  return (
    <div className={`canvas ${dropping ? "dropping" : ""}`} data-drop={t("canvas.dropHere")} onDragOver={onDragOver} onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDrop={onDrop} onDoubleClick={(event) => {
      if (!(event.target instanceof Element) || !event.target.classList.contains("react-flow__pane")) return;
      const rect = event.currentTarget.getBoundingClientRect();
      setPicker({ screen: { x: event.clientX - rect.left, y: event.clientY - rect.top }, position: rf.screenToFlowPosition({ x: event.clientX, y: event.clientY }) });
    }}>
      <NodeCreationContext.Provider value={openNodePicker}>
      <ReactFlow
        nodes={shownNodes}
        edges={shownEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onBeforeDelete={onBeforeDelete}
        onConnect={onConnect}
        onConnectStart={() => setPicker(null)}
        onConnectEnd={onConnectEnd}
        connectOnClick={false}
        isValidConnection={isValidConnection}
        onNodeDrag={onNodeDrag}
        onNodeDragStop={onNodeDragStop}
        onSelectionChange={onSelectionChange}
        onNodeClick={onNodeClick}
        onPaneClick={() => setPicker(null)}
        selectNodesOnDrag={false}
        nodeDragThreshold={5}
        nodeClickDistance={5}
        deleteKeyCode={inStage ? null : ["Backspace", "Delete"]}
        multiSelectionKeyCode={["Meta", "Shift"]}
        selectionOnDrag
        selectionMode={SelectionMode.Partial}
        panOnDrag={[1, 2]}
        panOnScroll
        zoomOnDoubleClick={false}
        minZoom={0.2}
        maxZoom={2}
        fitView={fitInitial}
        fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
        colorMode={theme}
        attributionPosition="bottom-left"
        proOptions={{ hideAttribution: false }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="var(--grid-dot)" />
        {loose.length >= 2 && (
          <NodeToolbar nodeId={loose} isVisible position={undefined}>
            <button className="btn sm secondary sel-group" data-testid="group-selection" onClick={() => void group(selectedBoxes().filter((b) => loose.includes(b.id)))}>
              <Group size={13} />
              {t("group.make")}
              <kbd>⌘G</kbd>
            </button>
          </NodeToolbar>
        )}
      </ReactFlow>
      </NodeCreationContext.Provider>
      {picker && <NodePicker key={`${picker.screen.x}:${picker.screen.y}:${picker.link?.nodeId ?? ""}`} target={picker} onClose={() => setPicker(null)} />}
      {view.nodes.length === 0 && view.groups.length === 0 && <StartCard />}
      <ViewControls />
    </div>
  );
}

function ViewControls() {
  const rf = useReactFlow();
  const { zoom } = useViewport();
  return (
    <div className="view-controls">
      <button className="ib" title="Zoom out" onClick={() => void rf.zoomOut({ duration: 120 })}>
        <Minus />
      </button>
      <span className="level">{Math.round(zoom * 100)}%</span>
      <button className="ib" title="Zoom in" onClick={() => void rf.zoomIn({ duration: 120 })}>
        <Plus />
      </button>
      <span className="vdiv" />
      <button className="ib" title={t("canvas.fit")} onClick={() => void rf.fitView({ padding: 0.2, maxZoom: 1, duration: 200 })}>
        <Maximize />
      </button>
      <span className="vdiv" />
      <TimelineToggle />
    </div>
  );
}

/** Opens the timeline under the canvas, even before anything is on it; it opens by itself once something is. */
function TimelineToggle() {
  const open = useStore((s) => s.timelineOpen);
  const has = useStore((s) => (s.view?.timeline.items.length ?? 0) > 0);
  const set = useStore((s) => s.set);
  return (
    <button className={`ib ${open || has ? "on" : ""}`} data-testid="timeline-toggle" title={t("timeline.toggle")} aria-pressed={open || has} disabled={has} onClick={() => set({ timelineOpen: !open })}>
      <Rows3 />
    </button>
  );
}

/** The empty canvas: the three ways in (01 First run). */
function StartCard() {
  const rf = useReactFlow();
  const set = useStore((s) => s.set);
  const center = () => {
    const r = document.querySelector(".canvas")?.getBoundingClientRect();
    return rf.screenToFlowPosition({ x: (r?.left ?? 0) + (r?.width ?? 800) / 2 - 112, y: (r?.top ?? 0) + (r?.height ?? 600) / 3 });
  };
  return (
    <div className="start-card">
      <h1>{t("canvas.startTitle")}</h1>
      <p>{t("canvas.startLede")}</p>
      <button
        className="way"
        onClick={async () => {
          const grants = await dx().files.pick("media");
          if (grants.length) await importGrants(grants, center());
        }}
      >
        <span className="mk">
          <ImagePlus />
        </span>
        <span className="col grow">
          <span className="t">{t("canvas.wayDrop")}</span>
          <span className="s">{t("canvas.wayDropSub")}</span>
        </span>
        <ChevronRight className="way-arrow" />
      </button>
      <button
        className="way"
        onClick={() => {
          set({ libraryOpen: true });
          setTimeout(() => document.querySelector<HTMLInputElement>("#library-search")?.focus(), 30);
        }}
      >
        <span className="mk">
          <LayoutGrid />
        </span>
        <span className="col grow">
          <span className="t">{t("canvas.wayAdd")}</span>
          <span className="s">{t("canvas.wayAddSub")}</span>
        </span>
        <ChevronRight className="way-arrow" />
      </button>
      <button className="way" onClick={() => document.querySelector<HTMLTextAreaElement>("#director-input")?.focus()}>
        <span className="mk agent">
          <Clapperboard />
        </span>
        <span className="col grow">
          <span className="t">{t("canvas.wayDirector")}</span>
          <span className="s">{t("canvas.wayDirectorSub")}</span>
        </span>
        <ChevronRight className="way-arrow" />
      </button>
    </div>
  );
}

/** Where a click in the library adds a node: the middle of what the canvas shows, nudged so repeats don't stack. */
let nudge = 0;
export function useCanvasCenter() {
  const rf = useReactFlow();
  return () => {
    const r = document.querySelector(".canvas")?.getBoundingClientRect();
    const p = rf.screenToFlowPosition({ x: (r?.left ?? 0) + (r?.width ?? 800) / 2, y: (r?.top ?? 0) + (r?.height ?? 600) / 2 });
    nudge = (nudge + 1) % 6;
    return { x: p.x - 112 + nudge * 24, y: p.y - 80 + nudge * 24 };
  };
}
