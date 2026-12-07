import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Plus, Route, Trash2 } from "lucide-react";
import { BlockingNodeEditor } from "./BlockingNodeEditor";
import type { PrevisOperation, SceneDocument, StageObject } from "@dx/previs";
import { movementSummary, type MovementNode } from "./movement-summary";
import "./object-movement.css";

export interface ObjectMovementPanelProps {
  scene: SceneDocument;
  object: StageObject;
  language: string;
  currentTimeUs: number;
  disabled?: boolean;
  pathPlanning: boolean;
  pathDisabledReason?: string;
  onBlockingApply?(ops: PrevisOperation[]): Promise<boolean>;
  onPathToggle(): void;
  onSeekKey(timeUs: number): void;
  onRetimePositionKey(fromUs: number, toUs: number): Promise<boolean>;
  onDeletePositionKey(timeUs: number): Promise<boolean>;
  onAddPositionKey?(): Promise<boolean>;
}

const number = (value: number, places = 1) => value.toFixed(places).replace(/\.?0+$/, "") || "0";
const seconds = (timeUs: number) => number(timeUs / 1e6, 3);

/** Route intent and timing, without exposing the transform data that implements it. */
export function ObjectMovementPanel(props: ObjectMovementPanelProps) {
  const { object, scene, currentTimeUs, disabled = false, pathPlanning } = props;
  const tr = (zh: string, en: string) => props.language === "zh" ? zh : en;
  const summary = useMemo(() => movementSummary(scene, object), [scene, object]);
  const [collapsed, setCollapsed] = useState(false);
  const [editingTime, setEditingTime] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const pendingRef = useRef(false);
  const locked = disabled || pending;
  const pointName = (index: number) => index === 0 ? tr("起点", "Start") : tr(`点 ${index}`, `Point ${index}`);
  const distance = (metres: number, approximate: boolean) => `${approximate ? "≈ " : ""}${number(metres)} ${tr("米", "m")}`;
  const duration = (time: number) => `${seconds(time)} ${tr("秒", "s")}`;
  useEffect(() => { setEditingTime(null); setFailure(""); setCollapsed(false); }, [scene.sceneId, object.id]);
  const commit = async (operation: () => Promise<boolean | undefined>) => {
    if (disabled || pendingRef.current) return false;
    pendingRef.current = true; setPending(true); setFailure("");
    try {
      const saved = await operation();
      if (!saved) setFailure(tr("未保存，请重试。", "Not saved. Please retry."));
      return saved === true;
    } catch (error) {
      setFailure(error instanceof Error ? error.message : String(error));
      return false;
    } finally { pendingRef.current = false; setPending(false); }
  };
  const timeEditor = (node: MovementNode) => node.authored && editingTime === node.timeUs && <><ArrivalTime
    key={"time-" + node.timeUs} label={`${pointName(node.index)} · ${tr("到达时间", "Arrival time")}`}
    timeUs={node.timeUs} fps={scene.exportSettings.fps} disabled={locked || !!object.keyframes.find(k => k.timeUs === node.timeUs)?.blocking?.cue}
    onCommit={next => commit(() => props.onRetimePositionKey(node.timeUs, next))} />
    {props.onBlockingApply && object.kind === "character" && <BlockingNodeEditor key={node.timeUs} actor={object} scene={scene}
      node={object.keyframes.find(k => k.timeUs === node.timeUs)!} language={props.language} disabled={locked}
      segment={summary.segments.find(s => s.toIndex === node.index)} onRetime={next => commit(() => props.onRetimePositionKey(node.timeUs, next))}
      onApply={ops => commit(() => props.onBlockingApply!(ops))} />}</>;
  const actions = (node: MovementNode) => node.authored && <div className="stage-movement-node-actions">
    <button type="button" disabled={locked} aria-expanded={editingTime === node.timeUs}
      aria-label={`${tr("调整到达时间", "Adjust arrival time")} · ${pointName(node.index)}`}
      title={tr("调整到达时间", "Adjust arrival time")}
      onClick={() => setEditingTime(value => value === node.timeUs ? null : node.timeUs)}>
      {editingTime === node.timeUs ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
    </button>
    <button type="button" disabled={locked}
      aria-label={`${tr("删除节点", "Delete point")} · ${pointName(node.index)}`}
      title={tr("删除此走位节点，可撤销", "Delete this movement point; Undo restores it")}
      onClick={() => void commit(() => props.onDeletePositionKey(node.timeUs))}><Trash2 size={14} /></button>
  </div>;
  const start = summary.nodes[0];
  return <section className="stage-movement-panel" data-testid="stage-object-movement" aria-label={tr("对象动线", "Object movement")}>
    <button type="button" className="stage-movement-heading" aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>
      <strong>{tr("规划动线", "Plan route")}</strong>
      <span>{summary.bound ? tr("跟随角色", "Held by actor") :
        `${summary.segmentCount} ${tr("段", "segments")} · ${distance(summary.distanceMeters, summary.approximate)} · ${duration(summary.durationUs)}`}</span>
      {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
    </button>
    {!collapsed && <>
      {summary.bound ? <p className="stage-movement-note">{tr("道具跟随持有角色移动。解除绑定后可单独规划路线。", "This prop follows its actor. Release it to plan its own route.")}</p> : <>
        <ol className="stage-movement-nodes">
          {start && <li className={Math.abs(currentTimeUs - start.timeUs) <= 0.5e6 / scene.exportSettings.fps ? "active" : ""}>
            <div className="stage-movement-node-row">
              <button type="button" className="stage-movement-node-seek" disabled={locked}
                aria-label={`${tr("定位", "Go to")} ${pointName(0)} · ${duration(start.timeUs)}`}
                onClick={() => props.onSeekKey(start.timeUs)}>
                <span>{pointName(0)}</span><small>{duration(start.timeUs)}</small>
              </button>
              {actions(start)}
            </div>
            {timeEditor(start)}
          </li>}
          {summary.segments.map(segment => {
            const node = summary.nodes[segment.toIndex]!;
            const label = `${pointName(segment.fromIndex)} → ${pointName(segment.toIndex)}`;
            const active = currentTimeUs > segment.startUs && currentTimeUs <= segment.endUs;
            return <li key={segment.endUs} className={active ? "active" : ""}>
              <div className="stage-movement-node-row">
                <span className="stage-movement-segment-number" aria-hidden="true">{segment.index}</span>
                <button type="button" className="stage-movement-node-seek" disabled={locked} aria-pressed={active}
                  aria-label={`${label} · ${tr("定位到达时间", "Go to arrival time")} ${duration(segment.endUs)}`}
                  onClick={() => props.onSeekKey(segment.endUs)}>
                  <span>{label}</span>
                  <small>{distance(segment.distanceMeters, segment.approximate)} · {duration(segment.durationUs)}
                    {segment.hold ? ` · ${segment.jumpDistanceMeters > 1e-6 ? tr("停留后切换", "Hold then switch") : tr("停留", "Hold")}` : ""}</small>
                </button>
                {actions(node)}
              </div>
              {timeEditor(node)}
            </li>;
          })}
        </ol>
        {!start && <p className="stage-movement-note">{tr("尚未规划动线。在画面中点选或按住左键绘制路线。", "No route yet. Plan a path, then click points or hold the left button to draw.")}</p>}
        {start && !summary.segmentCount && <p className="stage-movement-note">{tr("已设置起点，继续规划下一个节点。", "Start is set. Plan the next point to add movement.")}</p>}
      </>}
      <div className="stage-movement-actions">
        <button type="button" disabled={locked || (!pathPlanning && (!!props.pathDisabledReason || summary.bound))}
          title={props.pathDisabledReason} aria-pressed={pathPlanning} data-testid="stage-movement-plan"
          onClick={props.onPathToggle}><Route size={14} />{pathPlanning ? tr("结束规划", "Finish route") : tr("规划动线", "Plan route")}</button>
        {props.onAddPositionKey && !summary.bound && <button type="button" disabled={locked} data-testid="stage-movement-add-point"
          title={`${tr("记录当前时间的节点", "Add a point at the current time")} · ${duration(currentTimeUs)}`}
          onClick={() => void commit(() => props.onAddPositionKey!())}><Plus size={14} />{tr("添加节点", "Add point")}</button>}
      </div>
      {pathPlanning && object.kind === "character" && <p className="stage-movement-note">
        {tr("按住 Option / Alt 点击地面自动绕障。按住 Option / Alt + Shift 点击座面，对位入座。", "Option / Alt-click the floor to route around obstacles. Add Shift and click a seat surface to sit.")}
      </p>}
      {failure && <p className="stage-movement-error" role="status">{failure}</p>}
    </>}
  </section>;
}

function ArrivalTime({ label, timeUs, fps, disabled, onCommit }: {
  label: string; timeUs: number; fps: number; disabled: boolean;
  onCommit(toUs: number): Promise<boolean>;
}) {
  const [draft, setDraft] = useState(seconds(timeUs));
  const cancel = useRef(false);
  useEffect(() => setDraft(seconds(timeUs)), [timeUs]);
  return <label className="stage-movement-time">
    <span>{label}</span>
    <input type="number" aria-label={label} min={0} max={86400} step={1 / fps} value={draft} disabled={disabled}
      onChange={event => setDraft(event.target.value)} onFocus={() => { cancel.current = false; }}
      onKeyDown={event => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          event.preventDefault(); event.stopPropagation(); cancel.current = true;
          setDraft(seconds(timeUs)); event.currentTarget.blur();
        }
      }} onBlur={async () => {
        if (cancel.current) return;
        const value = Number(draft);
        if (!draft.trim() || !Number.isFinite(value) || value < 0 || value > 86400) { setDraft(seconds(timeUs)); return; }
        const next = Math.round(Math.round(value * fps) * 1e6 / fps);
        if (next === timeUs || !await onCommit(next)) setDraft(seconds(timeUs));
      }} /><span>s</span>
  </label>;
}
