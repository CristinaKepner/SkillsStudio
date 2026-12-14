import type { CameraFocus, SceneDocument } from "@dx/previs";

export const defaultCameraFocus = (): CameraFocus => ({
  mode: "off",
  distanceM: 3,
  fStop: 2.8,
});
export function CameraFocusControls({
  focus: stored,
  scene,
  update,
  tr,
  disabled = false,
}: {
  focus?: CameraFocus;
  scene: SceneDocument;
  update(focus: CameraFocus): void;
  tr(zh: string, en: string): string;
  disabled?: boolean;
}) {
  const focus = stored ?? defaultCameraFocus();
  const subjects = scene.objects.filter((o) => o.kind !== "group");
  const { subjectId: unused, ...base } = focus;
  return (
    <fieldset className="stage-camera-focus" disabled={disabled}>
      <label className="stage-field">
        <span>{tr("光学对焦", "Optical focus")}</span>
        <select
          data-testid="stage-optical-focus"
          value={focus.mode}
          onChange={(e) => {
            const mode = e.target.value as CameraFocus["mode"];
            update(
              mode === "subject"
                ? { ...base, mode, subjectId: subjects[0]!.id }
                : { ...base, mode },
            );
          }}
        >
          <option value="off">{tr("全清晰", "Deep focus")}</option>
          <option value="center">
            {tr("画面中心自动对焦", "Center autofocus")}
          </option>
          <option value="distance">{tr("锁定距离", "Lock distance")}</option>
          {subjects.length > 0 && (
            <option value="subject">
              {tr("跟随主体距离", "Track subject distance")}
            </option>
          )}
        </select>
      </label>
      {focus.mode !== "off" && (
        <>
          {focus.mode === "subject" && (
            <label className="stage-field">
              <span>{tr("对焦主体", "Focus subject")}</span>
              <select
                value={focus.subjectId}
                onChange={(e) =>
                  update({ ...focus, subjectId: e.target.value })
                }
              >
                {subjects.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {focus.mode === "distance" && (
            <label className="stage-field">
              <span>{tr("焦点距离 m", "Focus distance m")}</span>
              <input
                type="number"
                key={focus.distanceM}
                defaultValue={focus.distanceM}
                min={0.05}
                max={100000}
                step={0.05}
                onBlur={(e) => {
                  const n = e.currentTarget.valueAsNumber;
                  if (
                    Number.isFinite(n) &&
                    n >= 0.05 &&
                    n <= 100000 &&
                    n !== focus.distanceM
                  )
                    update({ ...focus, distanceM: n });
                  else e.currentTarget.value = String(focus.distanceM);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
              />
            </label>
          )}
          <label className="stage-field">
            <span>{tr("光圈", "Aperture")}</span>
            <select
              value={focus.fStop}
              onChange={(e) =>
                update({ ...focus, fStop: Number(e.target.value) })
              }
            >
              {Array.from(
                new Set([
                  0.95,
                  1.4,
                  2,
                  2.8,
                  4,
                  5.6,
                  8,
                  11,
                  16,
                  22,
                  focus.fStop,
                ]),
              )
                .sort((a, b) => a - b)
                .map((n) => (
                  <option key={n} value={n}>
                    f/{n}
                  </option>
                ))}
            </select>
          </label>
        </>
      )}
    </fieldset>
  );
}
