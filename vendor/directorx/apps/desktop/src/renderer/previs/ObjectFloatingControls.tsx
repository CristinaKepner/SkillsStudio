import { Focus, Move, MoveUpRight, Rotate3d, Route } from "lucide-react";
import "./object-floating.css";

type TransformMode = "translate" | "rotate" | "scale";
export interface ObjectFloatingControlsProps {
  objectId: string;
  language: string;
  mode: TransformMode;
  pathPlanning: boolean;
  disabled?: boolean;
  pathDisabledReason?: string;
  onMode(mode: TransformMode): void;
  onPathToggle(): void;
  onFocus(): void;
}

/** Direct manipulation stays beside the object; route details live in its inspector. */
export function ObjectFloatingControls(props: ObjectFloatingControlsProps) {
  const { language, mode, pathPlanning, disabled = false } = props;
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const stopInput = (event: React.SyntheticEvent) => event.stopPropagation();
  return (
    <div className="stage-object-tools" role="toolbar" data-testid="stage-object-tools" data-stage-selection-id={props.objectId} aria-label={tr("选中对象工具", "Selected object tools")}
      onPointerDown={stopInput} onPointerUp={stopInput} onDoubleClick={stopInput} onWheel={stopInput}>
      {([
        { id: "translate", icon: Move, label: tr("移动", "Move"), key: "W" },
        { id: "rotate", icon: Rotate3d, label: tr("旋转", "Rotate"), key: "E" },
        { id: "scale", icon: MoveUpRight, label: tr("缩放", "Scale"), key: "R" },
      ] as const).map(tool => <button type="button" key={tool.id} disabled={disabled}
        aria-pressed={mode === tool.id && !pathPlanning} aria-label={tool.label} aria-keyshortcuts={tool.key}
        title={`${tool.label} (${tool.key})`} onClick={() => props.onMode(tool.id)}>
        <tool.icon size={19} strokeWidth={1.7} /><span>{tool.label}</span>
      </button>)}
      <button type="button" disabled={disabled} data-testid="stage-focus-selection" aria-label={tr("聚焦选中对象", "Focus selected object")}
        title={tr("聚焦选中对象 (F)", "Focus selected object (F)")} aria-keyshortcuts="F" onClick={props.onFocus}>
        <Focus size={19} strokeWidth={1.7} /><span>{tr("聚焦", "Focus")}</span>
      </button>
      <span className="stage-object-tools-separator" aria-hidden="true" />
      <button type="button" data-testid="stage-plan-path" className="stage-object-path-tool" disabled={disabled || (!pathPlanning && !!props.pathDisabledReason)}
        aria-pressed={pathPlanning} aria-label={pathPlanning ? tr("结束规划", "Finish route") : tr("规划动线", "Plan route")}
        title={props.pathDisabledReason || tr("单击落点 / 长按左键画线 · 滚轮选时间 · V 或右键导航 · 退出导航后 Esc 结束规划", "Click to place / Hold LMB to draw · Wheel sets time · V or RMB to navigate · Esc finishes the route outside navigation")}
        onClick={props.onPathToggle}><Route size={19} strokeWidth={1.7} /><span>{pathPlanning ? tr("结束规划", "Finish route") : tr("规划动线", "Plan route")}</span>
      </button>
    </div>
  );
}
