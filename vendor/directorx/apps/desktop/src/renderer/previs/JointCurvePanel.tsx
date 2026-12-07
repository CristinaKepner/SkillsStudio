import { useState, type FormEvent } from "react";
import { JOINT_CURVE_AXES, sameJointCurve, sampleJointCurve,
  type JointCurveChannel, type JointCurveEdit, type JointCurveKey, type PrevisOperation, type StageObject } from "@dx/previs";
import "./joint-curve-panel.css";

type Tr = (zh: string, en: string) => string;
const degrees = (radians: number) => radians * 180 / Math.PI;
const radians = (degree: number) => degree * Math.PI / 180;
const numberText = (value: number) => Number(value.toFixed(6)).toString();
const slopeText = (value: number | undefined) => value === undefined ? "" : numberText(degrees(value));

function CurvePlot({ keys, timeUs, selected, tr }: {
  keys: JointCurveKey[]; timeUs: number; selected: number | null; tr: Tr;
}) {
  const start = keys[0]!.timeUs;
  const end = Math.max(start + 1, keys.at(-1)!.timeUs);
  const samples = Array.from({ length: 97 }, (_, index) => {
    const time = start + (end - start) * index / 96;
    return { time, angle: degrees(sampleJointCurve(keys, time) ?? 0) };
  });
  const values = [...samples.map(sample => sample.angle), ...keys.map(key => degrees(key.value))];
  const low = Math.min(-5, ...values), high = Math.max(5, ...values);
  const x = (time: number) => 12 + 216 * (time - start) / (end - start);
  const y = (angle: number) => 6 + 62 * (high - angle) / (high - low);
  return <svg viewBox="0 0 240 79" role="img" aria-label={tr("当前关节旋转曲线", "Current joint rotation curve")}>
    <path className="joint-curve-baseline" d={`M 12 ${y(0)} H 228`} />
    {timeUs >= start && timeUs <= end && <path className="joint-curve-playhead" d={`M ${x(timeUs)} 4 V 70`} />}
    <polyline className="joint-curve-path" points={samples.map(point => `${x(point.time)},${y(point.angle)}`).join(" ")} />
    {keys.map(key => <circle className={key.timeUs === selected ? "is-selected" : ""} key={key.timeUs}
      cx={x(key.timeUs)} cy={y(degrees(key.value))} r={key.timeUs === selected ? 3.5 : 2.4} />)}
  </svg>;
}

function CurveKeyFields({ initial, previousTimeUs, submit, cancel, disabled, tr }: {
  initial: JointCurveKey; previousTimeUs?: number; submit: (key: JointCurveKey, previousTimeUs?: number) => Promise<boolean>;
  cancel: () => void; disabled: boolean; tr: Tr;
}) {
  const [mode, setMode] = useState(initial.interpolation);
  const [busy, setBusy] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const slope = (name: string) => {
      const value = form.get(name);
      return typeof value === "string" && value.trim() !== "" ? radians(Number(value)) : undefined;
    };
    const inSlope = slope("inSlope"), outSlope = slope("outSlope");
    const key: JointCurveKey = {
      timeUs: Math.round(Number(form.get("time")) * 1e6),
      value: radians(Number(form.get("angle"))), interpolation: mode,
      ...(inSlope === undefined ? {} : { inSlope }),
      ...(outSlope === undefined ? {} : { outSlope }),
    };
    setBusy(true);
    try { if (await submit(key, previousTimeUs)) cancel(); } finally { setBusy(false); }
  }
  return <form onSubmit={event => void save(event)}>
    <fieldset disabled={disabled || busy}>
      <div className="joint-curve-grid">
        <label className="stage-field"><span>{tr("场次时间（秒）", "Scene time (s)")}</span>
          <input name="time" type="number" min={0} max={86400} step="any" required defaultValue={numberText(initial.timeUs / 1e6)} /></label>
        <label className="stage-field"><span>{tr("旋转（°）", "Rotation (°)")}</span>
          <input name="angle" type="number" step="any" required defaultValue={numberText(degrees(initial.value))} /></label>
        <label className="stage-field"><span>{tr("下一段插值", "Next segment")}</span>
          <select value={mode} onChange={event => setMode(event.target.value as JointCurveKey["interpolation"])}>
            <option value="linear">{tr("线性", "Linear")}</option>
            <option value="hold">{tr("保持", "Hold")}</option>
            <option value="cubic">{tr("三次曲线", "Cubic")}</option>
          </select>
        </label>
        <label className="stage-field"><span>{tr("入切线（°/秒）", "In slope (°/s)")}</span>
          <input name="inSlope" type="number" step="any" placeholder={tr("自动", "Auto")} defaultValue={slopeText(initial.inSlope)} />
        </label>
        <label className="stage-field"><span>{tr("出切线（°/秒）", "Out slope (°/s)")}</span>
          <input name="outSlope" type="number" step="any" placeholder={tr("自动", "Auto")} defaultValue={slopeText(initial.outSlope)} />
        </label>
      </div>
      <div className="joint-curve-buttons">
        <button type="submit" className="btn sm">{tr("应用关键帧", "Apply key")}</button>
        <button type="button" className="btn secondary sm" onClick={cancel}>{tr("取消", "Cancel")}</button>
      </div>
    </fieldset>
  </form>;
}

export function JointCurvePanel({ object, timeUs, disabled, tr, onApply, onSeek }: {
  object: StageObject; timeUs: number; disabled: boolean; tr: Tr;
  onApply: (ops: PrevisOperation[]) => Promise<boolean>; onSeek: (timeUs: number) => void;
}) {
  const joints = object.skeleton?.joints ?? [];
  const [open, setOpen] = useState(false);
  const [jointId, setJointId] = useState("torso");
  const [axis, setAxis] = useState<JointCurveChannel["axis"]>("x");
  const [layer, setLayer] = useState<JointCurveChannel["layer"]>("additive");
  const [selection, setSelection] = useState<{ key: JointCurveKey; editing: boolean } | null>(null);
  const [deleting, setDeleting] = useState(false);
  if (object.kind !== "character" || !joints.length) return null;
  const currentJoint = joints.find(joint => joint.id === jointId)?.id ?? joints[0]!.id;
  const channel = { jointId: currentJoint, axis, layer };
  const keys = object.jointCurves?.find(curve => sameJointCurve(curve, channel))?.keys ?? [];
  const selectedKey = selection?.editing ? keys.find(key => key.timeUs === selection.key.timeUs) : undefined;
  const editorKey = selection?.editing ? selectedKey : selection?.key;
  const apply = (edit: JointCurveEdit) => onApply([{ op: "pose.curve.edit", objectId: object.id, edit }]);
  function addAtPlayhead() {
    const time = Math.round(timeUs);
    const existing = keys.find(key => key.timeUs === time);
    const value = sampleJointCurve(keys, time) ?? 0;
    setSelection(existing ? { key: existing, editing: true }
      : { key: { timeUs: time, value, interpolation: "linear" }, editing: false });
  }
  async function remove(key?: JointCurveKey) {
    setDeleting(true);
    try {
      const changed = await apply(key ? { ...channel, kind: "deleteKey", timeUs: key.timeUs } : { ...channel, kind: "deleteCurve" });
      if (changed) setSelection(null);
    } finally { setDeleting(false); }
  }
  return <details className="stage-object-associations joint-curve-panel" onToggle={event => setOpen(event.currentTarget.open)} data-testid="stage-joint-curves">
    <summary>{tr("关节曲线", "Joint curves")}</summary>
    {open && <div className="joint-curve-content">
      <fieldset className="joint-curve-grid" disabled={disabled || deleting}>
        <label className="stage-field"><span>{tr("关节", "Joint")}</span>
          <select value={currentJoint} onChange={event => { setJointId(event.target.value); setSelection(null); }}>
            {joints.map(joint => <option key={joint.id} value={joint.id}>{joint.id}</option>)}
          </select>
        </label>
        <label className="stage-field"><span>{tr("局部轴", "Local axis")}</span>
          <select value={axis} onChange={event => { setAxis(event.target.value as JointCurveChannel["axis"]); setSelection(null); }}>
            {JOINT_CURVE_AXES.map(axis => <option key={axis} value={axis}>{axis.toUpperCase()}</option>)}
          </select>
        </label>
        <label className="stage-field joint-curve-layer"><span>{tr("动画层", "Layer")}</span>
          <select value={layer} onChange={event => { setLayer(event.target.value as JointCurveChannel["layer"]); setSelection(null); }}>
            <option value="additive">{tr("动作叠加", "Action correction")}</option>
            <option value="base">{tr("基础关节姿态", "Base joint pose")}</option>
          </select>
        </label>
      </fieldset>
      {keys.length > 0 && <>
        <CurvePlot keys={keys} timeUs={timeUs} selected={selectedKey?.timeUs ?? null} tr={tr} />
        <div className="joint-curve-keys" aria-label={tr("曲线关键帧", "Curve keys")}>
          {keys.map(key => <button key={key.timeUs} type="button" className="btn secondary sm"
            disabled={disabled || deleting} aria-pressed={key.timeUs === selectedKey?.timeUs}
            onClick={() => { onSeek(key.timeUs); setSelection({ key, editing: true }); }}>
            {numberText(key.timeUs / 1e6)} s · {numberText(degrees(key.value))}°
          </button>)}
        </div>
      </>}
      {layer === "additive" && <p className="stage-help">{tr("曲线两端保持末端值。仅修正一小段时，在区间两端添加 0° 键。",
        "Endpoints hold. Add 0° keys at both boundaries to keep a correction local.")}</p>}
      <div className="joint-curve-buttons">
        <button type="button" className="btn secondary sm" disabled={disabled || deleting} onClick={addAtPlayhead}>
          {tr("播放头处打键", "Key at playhead")}
        </button>
        {selectedKey
          ? <button type="button" className="btn secondary sm" disabled={disabled || deleting} onClick={() => void remove(selectedKey)}>
            {tr("删除关键帧", "Delete key")}
          </button>
          : keys.length > 0 && <button type="button" className="btn secondary sm" disabled={disabled || deleting} onClick={() => void remove()}>
            {tr("删除曲线", "Delete curve")}
          </button>}
      </div>
      {editorKey && <CurveKeyFields key={JSON.stringify(editorKey)} initial={editorKey} previousTimeUs={selectedKey?.timeUs}
        submit={(key, previousTimeUs) => apply({ ...channel, kind: "setKey", key,
          ...(previousTimeUs === undefined ? {} : { previousTimeUs }) })}
        cancel={() => setSelection(null)} disabled={disabled || deleting} tr={tr} />}
    </div>}
  </details>;
}
