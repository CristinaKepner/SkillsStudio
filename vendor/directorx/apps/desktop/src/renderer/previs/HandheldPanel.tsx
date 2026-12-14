import "./handheld-panel.css";
import { Circle, Scan, Square } from "lucide-react";
import type { SceneDocument, Shot } from "@dx/previs";
import { CameraFocusControls } from "./CameraFocusControls";
import { focalLengthToFov, fovToFocalLength } from "./camera-lens";
import type { useHandheldTake } from "./use-handheld-take";

export function HandheldPanel({
  session: s,
  onOpenViewfinder,
  scene,
  timeUs,
  shot,
  tr,
}: {
  session: ReturnType<typeof useHandheldTake>;
  onOpenViewfinder?(): void;
  scene: SceneDocument;
  timeUs: number;
  shot?: Shot;
  tr: (zh: string, en: string) => string;
}) {
  const active = s.mode !== "idle";
  const startSeconds = ((s.take?.startUs ?? timeUs) / 1e6).toFixed(2);
  const bound = (key: "inUs" | "outUs", seconds: number) => {
    if (!s.take || !Number.isFinite(seconds)) return;
    const frameUs = Math.max(1, Math.round(1e6 / scene.exportSettings.fps));
    const us = Math.round(
      (Math.round(seconds * scene.exportSettings.fps) * 1e6) /
        scene.exportSettings.fps,
    );
    const min = key === "inUs" ? s.take.startUs : s.settings.inUs + frameUs;
    const max =
      key === "outUs"
        ? s.take.samples.at(-1)!.timeUs
        : s.settings.outUs - frameUs;
    if (min <= max)
      s.setSettings((old) => ({
        ...old,
        [key]: Math.max(min, Math.min(max, us)),
      }));
  };
  return (
    <section className="stage-handheld">
      {onOpenViewfinder && <button type="button" className="btn primary stage-handheld-enter" data-testid="stage-open-viewfinder"
        disabled={active || s.busy || !s.available} onClick={onOpenViewfinder}>
        <Scan size={16} aria-hidden="true" />{tr("进入手持取景器", "Open handheld viewfinder")}
      </button>}
      <strong>{tr("手持拍摄", "Handheld shooting")}</strong>
      {s.mode === "record" ? (
        <>
          <output>
            {tr("正在录制", "Recording")} · {(timeUs / 1e6).toFixed(2)} s
          </output>
          <button
            type="button"
            className="btn primary"
            aria-keyshortcuts="R"
            data-testid="stage-handheld-stop"
            onClick={() => s.stop()}
          >
            <Square size={14} fill="currentColor" aria-hidden="true" />
            {tr("停止录制", "Stop recording")} <kbd aria-hidden="true">R</kbd>
          </button>
          <button className="btn secondary sm" onClick={() => s.stop(false)}>
            {tr("取消本次录制", "Cancel recording")}
          </button>
        </>
      ) : (
        <>
          {s.mode === "review" && (
            <button type="button" className="btn primary" aria-keyshortcuts="R" onClick={() => s.stop()}>
              <Square size={14} fill="currentColor" aria-hidden="true" />
              {tr("停止回看", "Stop review")} <kbd aria-hidden="true">R</kbd>
            </button>
          )}
          <button
            type="button"
            className="btn primary"
            aria-keyshortcuts={active ? undefined : "R"}
            data-testid="stage-handheld-record"
            disabled={active || s.busy || !s.available}
            onClick={() => s.record(!!s.take)}
          >
            <Circle size={14} fill="currentColor" aria-hidden="true" />
            {s.take
              ? tr("重新录制镜头移动", "Re-record camera movement")
              : tr("开始录制镜头移动", "Record camera movement")}
            {!active && <kbd aria-hidden="true">R</kbd>}
          </button>
          {!active && <small>
            {s.take
              ? tr(`从上次录制的起点（${startSeconds} 秒）重新开始。`, `Recording restarts at ${startSeconds} s, where the last take began.`)
              : tr(`从时间线当前的 ${startSeconds} 秒开始录制。`, `Recording starts at ${startSeconds} s on the timeline.`)}
            {" "}{tr("按住鼠标右键转动镜头，用 WASD 移动。触摸板用户可按 V 漫游。",
              "Hold the right mouse button to turn the camera and use WASD to move. On a trackpad, press V to move around.")}
          </small>}
          {!s.take && shot && (
            <button
              type="button"
              className="btn secondary sm"
              disabled={active || s.busy || !s.available}
              onClick={() => s.record(false, shot)}
            >
              {tr("按所选镜头重拍", "Retake selected shot")}
            </button>
          )}
        </>
      )}
      <label className="stage-field">
        <span>{tr("锁定朝向", "Aim lock")}</span>
        <select
          disabled={active || s.busy}
          value={s.settings.subjectId}
          onChange={(e) => {
            const id = e.currentTarget.value;
            s.setSettings((old) => ({ ...old, subjectId: id }));
          }}
        >
          <option value="">{tr("原视线", "Recorded aim")}</option>
          {scene.objects
            .filter((o) => o.kind !== "group")
            .map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
        </select>
      </label>
      <label className="stage-field">
        <span>{tr("等效焦距", "Focal length")}</span>
        <select
          aria-label={tr("等效焦距", "Focal length")}
          disabled={active || s.busy}
          value={
            s.fov === undefined
              ? ""
              : Math.round(
                  fovToFocalLength(
                    s.fov,
                    scene.exportSettings.width / scene.exportSettings.height,
                  ),
                )
          }
          onChange={(e) => {
            const mm = +e.target.value;
            s.setSettings((old) => ({
              ...old,
              fov: mm
                ? focalLengthToFov(
                    mm,
                    scene.exportSettings.width / scene.exportSettings.height,
                  )
                : undefined,
            }));
          }}
        >
          <option value="">{tr("录制视角", "Recorded lens")}</option>
          {[18, 24, 35, 50, 85, 100, 135]
            .filter((mm) => {
              const f = focalLengthToFov(
                mm,
                scene.exportSettings.width / scene.exportSettings.height,
              );
              return f >= 5 && f <= 150;
            })
            .map((mm) => (
              <option key={mm} value={mm}>
                {mm} mm
              </option>
            ))}
        </select>
      </label>
      <CameraFocusControls
        scene={scene}
        focus={s.focus}
        update={(focus) => s.setSettings((old) => ({ ...old, focus }))}
        tr={tr}
        disabled={active || s.busy}
      />
      {s.take && s.mode !== "record" && (
        <fieldset disabled={active || s.busy || !s.available}>
          <label className="stage-field">
            <span>{tr("镜头名", "Shot name")}</span>
            <input
              value={s.name}
              maxLength={128}
              onChange={(e) => s.setName(e.target.value)}
            />
          </label>
          {(["inUs", "outUs"] as const).map((key) => (
            <label className="stage-field" key={key}>
              <span>
                {key === "inUs" ? tr("入点 s", "In s") : tr("出点 s", "Out s")}
              </span>
              <input
                type="number"
                key={s.settings[key]}
                defaultValue={+(s.settings[key] / 1e6).toFixed(5)}
                step={1 / scene.exportSettings.fps}
                min={s.take!.startUs / 1e6}
                max={s.take!.samples.at(-1)!.timeUs / 1e6}
                onBlur={(e) => {
                  bound(key, e.currentTarget.valueAsNumber);
                  e.currentTarget.value = String(s.settings[key] / 1e6);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            </label>
          ))}
          {(["stabilization", "shake"] as const).map((key) => (
            <label className="stage-handheld-range" key={key}>
              <span>
                {key === "shake"
                  ? tr("手抖", "Shake")
                  : tr("稳定度", "Stabilization")}
              </span>
              <output>{Math.round(s.settings[key] * 100)}%</output>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={s.settings[key]}
                onChange={(e) => {
                  const value = e.currentTarget.valueAsNumber;
                  s.setSettings((old) => ({ ...old, [key]: value }));
                }}
              />
            </label>
          ))}

          {s.settings.shake > 0 && (
            <>
              <label className="stage-field">
                <span>{tr("抖动速度", "Shake speed")}</span>
                <select
                  value={s.settings.shakeSpeed ?? 1}
                  onChange={(e) => {
                    const n = +e.target.value;
                    s.setSettings((old) => ({ ...old, shakeSpeed: n }));
                  }}
                >
                  {[0.5, 1, 1.5, 2].map((n) => (
                    <option key={n} value={n}>
                      {n}×
                    </option>
                  ))}
                </select>
              </label>
              <button
                className="btn secondary sm"
                onClick={() =>
                  s.setSettings((old) => ({
                    ...old,
                    shakeSeed: (old.shakeSeed ?? 0) + 1,
                  }))
                }
              >
                {tr("切换抖动种子", "Change shake seed")} ·{" "}
                {s.settings.shakeSeed ?? 0}
              </button>
            </>
          )}
          <button className="btn secondary sm" onClick={s.restore}>
            {tr("恢复原始录制", "Restore original take")}
          </button>
          <button className="btn secondary sm" onClick={s.review}>
            {tr("回看修剪片段", "Review trimmed take")}
          </button>
          <button
            className="btn secondary sm"
            data-testid="stage-handheld-save"
            onClick={() => void s.save()}
          >
            {tr("创建机位和镜头", "Create camera and shot")}
          </button>
          <button className="btn secondary sm" onClick={s.discard}>
            {tr("丢弃草稿", "Discard draft")}
          </button>
        </fieldset>
      )}
    </section>
  );
}
