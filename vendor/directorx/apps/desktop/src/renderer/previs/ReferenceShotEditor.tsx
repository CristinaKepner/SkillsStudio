import { isWhiteModelTier, WHITE_MODEL_TIERS } from "@dx/previs";
import type { ReviewedShot } from "./reference-shot-review";
type Props = {
  shot: ReviewedShot;
  smartWhiteModel: boolean;
  change(patch: Partial<ReviewedShot>): void;
  tr(zh: string, en: string): string;
};

export function ReferenceShotEditor({ shot, change, smartWhiteModel, tr }: Props) {
  const updateActor = (i: number, patch: Partial<ReviewedShot["actors"][number]>) =>
    change({ actors: shot.actors.map((actor, index) => (index === i ? { ...actor, ...patch } : actor)) });
  return (
    <section className="ref-shot-editor">
      <label>
        {tr("镜头名", "Shot name")}
        <input maxLength={120} value={shot.name} onChange={(e) => change({ name: e.target.value })} />
      </label>
      <div className="ref-fields">
        <label>
          {tr("景别", "Framing")}
          <select
            value={shot.framing}
            onChange={(e) => change({ framing: e.target.value as ReviewedShot["framing"] })}
          >
            <option value="wide">{tr("全景", "Wide")}</option>
            <option value="medium">{tr("中景", "Medium")}</option>
            <option value="close">{tr("近景", "Close-up")}</option>
          </select>
        </label>
        <label>
          {tr("运镜", "Camera move")}
          <select
            value={shot.cameraKeys?.length ? "trajectory" : shot.movement}
            onChange={(e) => change({ movement: e.target.value as ReviewedShot["movement"], cameraKeys: undefined })}
          >
            {shot.cameraKeys?.length ? <option value="trajectory">{tr("参考片相机轨迹", "Reference camera path")}</option> : null}
            <option value="fixed">{tr("固定", "Static")}</option>
            <option value="push">{tr("推进", "Push in")}</option>
            <option value="pull">{tr("拉远", "Pull back")}</option>
            <option value="panLeft">{tr("向左摇摄", "Pan left")}</option>
            <option value="panRight">{tr("向右摇摄", "Pan right")}</option>
            <option value="truckLeft">{tr("左移", "Truck left")}</option>
            <option value="truckRight">{tr("右移", "Truck right")}</option>
          </select>
        </label>
        <label>
          {tr("场景", "Setting")}
          <select
            value={shot.setting}
            onChange={(e) => change({ setting: e.target.value as ReviewedShot["setting"] })}
          >
            <option value="unspecified">{tr("空白片场", "Empty stage")}</option>
            <option value="interior">{tr("室内", "Interior")}</option>
            <option value="exterior">{tr("室外", "Exterior")}</option>
          </select>
        </label>
        <label>
          {tr("环境色", "Set color")}
          <input
            type="color"
            value={shot.color ?? "#808080"}
            onChange={(e) => change({ color: e.target.value })}
          />
        </label>
      </div>
      <fieldset>
        <legend>{tr("出镜角色与画面站位", "Cast and screen positions")}</legend>
        {shot.actors.length > 0 && (
          <small>
            {tr("跨镜头使用同名以复用角色。", "Use the same name across shots to reuse an actor.")}
          </small>
        )}
        {shot.actors.map((actor, i) => (
          <div className="ref-actor" key={i}>
            <input
              aria-label={tr("角色名", "Actor name")}
              maxLength={100}
              value={actor.name}
              onChange={(e) => updateActor(i, { name: e.target.value })}
            />
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={actor.x}
              aria-label={tr("画面横向位置", "Horizontal screen position")}
              title={Math.round(actor.x * 100) + "%"}
              onChange={(e) => updateActor(i, { x: Number(e.target.value) })}
            />
            <select
              aria-label={tr("角色姿态", "Actor posture")}
              value={actor.posture ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                updateActor(i, { posture: value === "standing" || value === "seated" ? value : undefined, postureKeys: undefined });
              }}
            >
              <option value="">{tr("姿态待定", "Unspecified pose")}</option>
              <option value="standing">{tr("站姿", "Standing")}</option>
              <option value="seated">{tr("坐姿", "Seated")}</option>
            </select>
            <button
              aria-label={tr("移除此角色", "Remove actor")}
              onClick={() => change({ actors: shot.actors.filter((_, index) => index !== i) })}
            >
              ×
            </button>
            {smartWhiteModel && <div className="ref-actor-tier">
              <label>{tr("本镜白模", "Shot model")}
                <select aria-label={tr("本镜角色白模精度", "Actor tier in this shot")}
                  value={actor.whiteModel?.tier ?? "L0"}
                  onChange={event => {
                    const tier = event.target.value;
                    if (isWhiteModelTier(tier)) updateActor(i, {
                      whiteModel: { ...actor.whiteModel, tier, reason: tr("审阅时手动选择", "Selected during review") },
                    });
                  }}>{WHITE_MODEL_TIERS.map(tier => <option key={tier}>{tier}</option>)}</select>
              </label>
              <small>{actor.whiteModel?.reason || tr("未确认小幅精细动作特写，使用 L0。", "L0 by default. A close-up of small, precise movement qualifies for L2.")}</small>
            </div>}
          </div>
        ))}
        <button
          disabled={shot.actors.length >= 12}
          onClick={() => {
            let index = shot.actors.length + 1;
            while (shot.actors.some((actor) => actor.name === tr("角色 ", "Actor ") + index)) index++;
            change({ actors: [...shot.actors, { name: tr("角色 ", "Actor ") + index, x: 0.5 }] });
          }}
        >
          {tr("添加角色", "Add actor")}
        </button>
      </fieldset>
      <fieldset>
        <legend>{tr("布景道具", "Set dressing")}</legend>
        {(shot.props ?? []).map((prop, i) => {
          const edit = (patch: Partial<typeof prop>) =>
            change({ props: shot.props!.map((item, n) => (n === i ? { ...item, ...patch } : item)) });
          return (
            <div className="ref-prop" key={i}>
              <div className="ref-fields">
                <label>
                  {tr("种类", "Prop type")}
                  <select
                    value={prop.kind}
                    onChange={(e) => edit({ kind: e.target.value as typeof prop.kind })}
                  >
                    {[
                      ["chair", "椅子", "Chair"],
                      ["table", "桌子", "Table"],
                      ["sofa", "沙发", "Sofa"],
                      ["cabinet", "柜子", "Cabinet"],
                      ["bookcase", "书架", "Bookcase"],
                      ["lamp", "灯", "Lamp"],
                      ["box", "方体", "Box"],
                    ].map(([id, zh, en]) => (
                      <option key={id} value={id}>
                        {tr(zh!, en!)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {tr("名称", "Prop name")}
                  <input value={prop.name} maxLength={100} onChange={(e) => edit({ name: e.target.value })} />
                </label>
                <label>
                  {tr("景深位置", "Placement")}
                  <select
                    value={prop.depth}
                    onChange={(e) => edit({ depth: e.target.value as typeof prop.depth })}
                  >
                    <option value="foreground">{tr("前景", "Foreground")}</option>
                    <option value="middle">{tr("中景", "Middle")}</option>
                    <option value="background">{tr("后景", "Background")}</option>
                  </select>
                </label>
              </div>
              <div className="ref-actions">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  aria-label={tr("道具横向位置", "Prop screen position")}
                  value={prop.x}
                  onChange={(e) => edit({ x: Number(e.target.value) })}
                />
                <button onClick={() => change({ props: shot.props?.filter((_, n) => n !== i) })}>
                  {tr("移除道具", "Remove prop")}
                </button>
              </div>
            </div>
          );
        })}
        <button
          disabled={(shot.props?.length ?? 0) >= 12}
          onClick={() =>
            change({
              props: [
                ...(shot.props ?? []),
                { kind: "chair", name: tr("椅子", "Chair"), x: 0.5, depth: "middle" },
              ],
            })
          }
        >
          {tr("添加道具", "Add prop")}
        </button>
      </fieldset>
      <label>
        {tr("镜头说明", "Shot notes")}
        <textarea
          rows={2}
          maxLength={1000}
          value={shot.notes ?? ""}
          onChange={(e) => change({ notes: e.target.value })}
        />
      </label>
    </section>
  );
}
