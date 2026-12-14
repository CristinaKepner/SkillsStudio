import { useEffect, useMemo, useRef, useState, type ReactElement } from "react";
import { Pipette, Plus, X } from "lucide-react";
import { TERRAIN_STARTERS, hasTerrainCompanions, terrainPresetMode, lakeSettingsFor, terrainObjectKind, terrainScatterSource, type PropMaterial, type SceneDocument, type TerrainStroke } from "@dx/previs";
import { TerrainPresetLibrary, terrainPresetChoices, type TerrainCategory, type TerrainPresetChoice } from "./terrain-preset-library";
import "./terrain-panel.css";

export interface TerrainBrushSettings extends Omit<TerrainStroke, "points" | "seed" | "strength"> {
  inputMode: "brush" | "line" | "stamp" | "area" | "pen" | "radius";
  category?: TerrainCategory;
  density?: number;
  waterlineOffset?: number;
  pickHeight: boolean;
  waterColor: string;
  createSize: number;
  starterSeed?: number;
  autoSculpt?: boolean;
  handleMode?:import("./road-handles").RoadHandleMode;
}
export const defaultTerrainBrushSettings = (): TerrainBrushSettings => ({ mode: "landform", category: "terrain",
  landform: "drumlins", inputMode: "brush", diameter: 72, density: .35, falloff: .65, stepHeight: 1,
  targetHeight: 0, pickHeight: false, waterColor: "#77a3b0", createSize: 128, spacing: 3, variation: .35 });
type Props = {
  scene: SceneDocument; language: string; settings: TerrainBrushSettings;
  onChange(settings: TerrainBrushSettings): void; onClose(): void; onCreate(size: number): void | Promise<void>;
  onCancel?(): void; onFrame?(): void;
  constructionControls: ReactElement | null;
  onConstructionChange(active: boolean): void;
  busy: boolean; error?: string; notice?: string; materials?: readonly PropMaterial[]; hasTerrain?: boolean;
};
const SHAPES = [
  ["raise", "抬高", "Raise"], ["lower", "挖低", "Lower"], ["smooth", "抹平", "Smooth"], ["flatten", "压平", "Flatten"],
  ["level", "定高", "Set height"], ["plateau", "台地", "Plateau"], ["ramp", "坡道", "Ramp"], ["slope", "陡缓", "Slope"],
  ["ridge", "山脊", "Ridge"], ["terrace", "梯级", "Terrace"], ["cliff", "陡崖", "Cliff"], ["noise", "起伏", "Roughen"],
] as const;
// Default gestures from Cinemap ground-gestures.json, 2026-09-27,
// SHA-256 bfdff3b6f5277032a00d12f3430195aefd9c7b37b34f3c69ac2ff4f9df1408b3.
// The sampled landforms use paint except these two whose gesture is place/grow.
const landformStampDefaults = new Set(["caldera", "buttes"]);
const materialKey = (m: PropMaterial) => JSON.stringify([m.name, m.color, m.roughness, m.metalness]);
const CATEGORIES = [
  ["terrain", "地形", "Terrain"], ["landform", "地貌", "Landforms"], ["vegetation", "植被", "Plants"],
  ["surface", "地表", "Surface"], ["paving", "铺装", "Paving"], ["water", "水源", "Water"], ["shape", "塑形", "Sculpt"],
] as const;
/** Tool settings are transient. The viewport commits one completed stroke as one undoable edit. */
export function TerrainPanel({ scene, language, settings, onChange, onClose, onCreate, onCancel, onFrame, constructionControls, onConstructionChange, busy, error, notice, materials = [], hasTerrain }: Props) {
  const tr = (zh: string, en: string) => language === "zh" ? zh : en;
  const change = (patch: Partial<TerrainBrushSettings>) => onChange({ ...settings, ...patch });
  const terrainPresent = scene.objects.some(object => terrainObjectKind(scene, object) === "terrain");
  const terrainAvailable = hasTerrain ?? terrainPresent;
  const group = settings.category ?? "shape";
  const choices = useMemo(() => terrainPresetChoices.filter(p => p.category === group), [group]);
  const lake = settings.mode === "landform" ? lakeSettingsFor(settings.landform) : undefined;
  const waterBrush = settings.mode === "water" && !!settings.waterProfile;
  const stamp = settings.mode === "place-preset" || !!lake;
  const selectedPreset = settings.mode === "plant-mix" ? "mix:" + settings.plantMix : waterBrush ? settings.prefabId ?? settings.waterProfile : settings.mode === "landform" ? settings.landform : settings.mode === "place-preset" ? settings.prefabId :
    settings.mode === "paint" ? choices.find(p => p.material && settings.material && materialKey(p.material) === materialKey(settings.material))?.id : undefined;
  const choose = (p: TerrainPresetChoice) => {
    change({ category: p.category, plantMix: p.plantMix, mode: terrainPresetMode(p),
      waterProfile: p.waterProfile, inputMode: !p.waterProfile && (p.prefabId || (p.landform && (landformStampDefaults.has(p.landform) || lakeSettingsFor(p.landform)))) ? "stamp" : "brush", landform: p.landform, prefabId: p.prefabId,
      diameter: p.diameter ?? settings.diameter, waterlineOffset: undefined, waterColor: p.waterColor ?? settings.waterColor,
      material: p.material, pickHeight: false });
  };
  const switchCategory = (category: TerrainCategory) => {
    onConstructionChange(false);
    if (category === group) return;
    const choice = terrainPresetChoices.find(p => p.category === category);
    if (choice) choose(choice);
    else change({ category, mode: "raise", inputMode: "brush", landform: undefined, prefabId: undefined, pickHeight: false });
  };
  const sources = useMemo(() => {
    const found = new Set<string>();
    return scene.objects.filter(object => terrainScatterSource(scene, object)).sort((a, b) =>
      Number(!!a.terrainScatter) - Number(!!b.terrainScatter) || Number(!/tree|树|草|bush|花|rock|石/i.test(a.name)) - Number(!/tree|树|草|bush|花|rock|石/i.test(b.name)))
      .filter(object => { if (found.has(object.assetId!)) return false; found.add(object.assetId!); return true; });
  }, [scene]);
  const palette = useMemo(() => {
    const found = new Set<string>();
    return materials.filter(m => { const key = materialKey(m); if (found.has(key)) return false; found.add(key); return true; });
  }, [materials]);
  const hints: Partial<Record<TerrainStroke["mode"], string>> = {
    flatten: tr("把笔刷覆盖区域压到落笔处的高度。", "Flatten toward the height where the stroke starts."),
    level: tr("把覆盖区域调整到指定高度，可先吸取地形高度。", "Move the surface toward a chosen height, or pick it from the terrain."),
    ramp: tr("沿拖动方向连接起点与终点，形成坡道。", "Connect the start and end of a drag with a ramp."),
    paint: tr("涂抹地表材质；保留笔刷范围以外的地面。", "Paint surface materials within the brush footprint."),
    water: waterBrush ? undefined : tr("在地形上绘制指定水位的水面。", "Paint water at the chosen elevation."),
    "erase-water": tr("擦除笔刷范围内的水面。", "Erase water inside the brush footprint."),
    scatter: tr("复制场景中的静态素材，自动放到地面上。", "Place copies of an existing static asset on the terrain."),
    "erase-scatter": tr("只擦除散布笔刷添加的素材，保留原有物体。", "Erase brush-scattered copies, keeping original objects."),
  };
  return <section className="stage-terrain-panel" aria-label={tr("地形编辑", "Terrain editing")} aria-busy={busy}>
    <div className="stage-terrain-groups" role="group" aria-label={tr("地形工具", "Terrain tools")}>
      {CATEGORIES.map(([category, zh, en]) => <button type="button" key={category} disabled={busy} aria-pressed={!constructionControls && group === category}
        onClick={() => switchCategory(category)}>{tr(zh, en)}</button>)}
      <button type="button" disabled={busy} aria-pressed={!!constructionControls}
        onClick={() => onConstructionChange(true)}>{tr("道路与墙", "Roads & walls")}</button>
    </div>
    {onFrame && terrainPresent && <button className="btn secondary sm" type="button" disabled={busy} onClick={onFrame}>{tr("查看整片地形", "Frame entire terrain")}</button>}
    <div className="stage-terrain-intro"><p>{tr("每一笔都可撤销。按 Esc 退出绘制。", "Each stroke can be undone. Press Esc to leave drawing mode.")}</p>
      <button className="ib" type="button" onClick={onClose} aria-keyshortcuts="Escape" aria-label={tr("退出地形编辑", "Exit terrain editing")} title={tr("退出地形编辑 (Esc)", "Exit terrain editing (Esc)")}><X size={14} /></button></div>
    {constructionControls ?? <>
    {!terrainAvailable && terrainPresent && <p className="stage-terrain-help">{tr("请先显示地形，并确保地形没有旋转、绑定或动画，再开始绘制。", "Show the terrain and remove any rotation, binding or animation before painting.")}</p>}
    {!terrainAvailable && !terrainPresent && <div className="stage-terrain-create">
      <p>{tr("当前场次还没有可编辑地形。", "This scene has no editable terrain yet.")}</p>
      <label className="stage-terrain-field"><span>{tr("起手地形","Starter terrain")}</span><select value={settings.starter ?? "flat"}
        disabled={busy} onChange={e=>change({starter:e.target.value as TerrainStroke["starter"]})}>
        {TERRAIN_STARTERS.map(p=><option key={p.id} value={p.id}>{tr(p.zh,p.en)}</option>)}
      </select></label>
      {settings.starter && settings.starter!=="flat" && <>
        <TerrainNumber label={tr("随机种子","Seed")} value={settings.starterSeed??1} min={0} max={4294967295} step={1} disabled={busy}
          onChange={v=>change({starterSeed:Math.floor(v)})}/>
        <button className="btn secondary sm" disabled={busy} onClick={()=>change({starterSeed:crypto.getRandomValues(new Uint32Array(1))[0]})}>{tr("换种子","Shuffle seed")}</button>
        <TerrainNumber label={tr("起伏 / m","Relief / m")} value={settings.relief??Math.min(12,settings.createSize*.09)} min={0} max={60} step={.1} disabled={busy} onChange={relief=>change({relief})}/>
      </>}
      <TerrainNumber label={tr("地形边长 / m", "Ground size / m")} value={settings.createSize} min={8} max={512} step={8} disabled={busy}
        onChange={createSize => change({ createSize })} />
      <button className="btn secondary sm" type="button" disabled={busy} onClick={() => void onCreate(settings.createSize)}><Plus size={14} />{tr(settings.starter && settings.starter!=="flat" ? "生成地形" : "创建平地", "Create ground")}</button>
    </div>}
    <fieldset disabled={busy || !terrainAvailable}>
      {group==="shape" && <label className="stage-terrain-field"><span>{tr("自动识别塑形手势","Recognize sculpt gestures")}</span><input type="checkbox"
        checked={!!settings.autoSculpt} onChange={e=>change({autoSculpt:e.target.checked,mode:"raise",inputMode:"brush",pickHeight:false})}/></label>}
      {group==="shape" && settings.autoSculpt && <p className="stage-terrain-help">{tr("向上或向下拖动抬高或挖低；横拖塑山脊，斜划切沟。顺时针圈出平台，逆时针圈出盆地。","Drag up or down to raise or lower, sideways for a ridge, diagonally for a trench. Circle clockwise for a plateau, counterclockwise for a basin.")}</p>}
      {choices.length > 0 && <TerrainPresetLibrary key={group} choices={choices} selection={selectedPreset} language={language} choose={choose} />}
      {group === "shape" && !settings.autoSculpt && <div className="stage-terrain-modes" role="group" aria-label={tr("塑形方式", "Sculpting mode")}>
        {SHAPES.map(([mode, zh, en]) => <button type="button" key={mode} aria-pressed={settings.mode === mode}
          onClick={() => change({ mode, pickHeight: false })}>{tr(zh, en)}</button>)}
      </div>}
      {group === "water" && <div className="stage-terrain-modes" role="group" aria-label={tr("水面工具", "Water tool")}>
        {settings.prefabId && settings.waterProfile && <>
          <button type="button" aria-pressed={waterBrush} onClick={() => change({ mode: "water", inputMode: "brush" })}>{tr("手绘水域", "Draw water body")}</button>
          <button type="button" aria-pressed={settings.mode === "place-preset"} onClick={() => change({ mode: "place-preset", inputMode: "stamp" })}>{tr("放置原版模型", "Place original model")}</button>
        </>}
        <button type="button" aria-pressed={settings.mode === "water" && !waterBrush} onClick={() => change({ mode: "water", waterProfile: undefined, prefabId: undefined, inputMode: "brush", targetHeight: settings.targetHeight ?? 0 })}>{tr("绘制水面", "Paint water")}</button>
        <button type="button" aria-pressed={settings.mode === "erase-water"} onClick={() => change({ mode: "erase-water", waterProfile: undefined, prefabId: undefined, inputMode: "brush", pickHeight: false })}>{tr("擦除水面", "Erase water")}</button>
      </div>}
      {group === "vegetation" && <>
        <div className="stage-terrain-modes" role="group" aria-label={tr("植物与素材工具", "Plant and asset tools")}>
          <button type="button" disabled={!sources.length} aria-pressed={settings.mode === "scatter"} onClick={() => change({ mode: "scatter", inputMode: "brush", sourceObjectId: sources.some(o => o.id === settings.sourceObjectId) ? settings.sourceObjectId : sources[0]?.id })}>{tr("散布素材", "Scatter")}</button>
          <button type="button" aria-pressed={settings.mode === "erase-scatter"} onClick={() => change({ mode: "erase-scatter" })}>{tr("擦除散布", "Erase copies")}</button>
        </div>
        {(settings.mode === "scatter" || settings.mode === "erase-scatter") && (sources.length > 0 ? <label className="stage-terrain-field"><span>{tr("源素材", "Source asset")}</span><select aria-label={tr("散布源素材", "Scatter source asset")}
          value={sources.some(o => o.id === settings.sourceObjectId) ? settings.sourceObjectId : ""} onChange={e => change({ sourceObjectId: e.target.value || undefined })}>
          <option value="" disabled={settings.mode === "scatter"}>{tr(settings.mode === "scatter" ? "选择素材" : "全部散布素材", settings.mode === "scatter" ? "Choose asset" : "All scattered assets")}</option>
          {sources.map(object => <option key={object.id} value={object.id}>{object.name}</option>)}
        </select></label> : <p className="stage-terrain-help">{tr("先在场景中放入树木、岩石或其他静态素材，再使用散布笔刷。", "Add a tree, rock or another static asset to this scene before using the scatter brush.")}</p>)}
      </>}
      {settings.mode !== "plant-mix" && hasTerrainCompanions(settings) && <label className="stage-terrain-field">
        <span>{tr("配套素材", "Companion assets")}</span><input type="checkbox" checked={settings.companions !== false}
          aria-label={tr("配套素材", "Companion assets")} onChange={e => change({ companions: e.target.checked })} />
      </label>}
      {hints[settings.mode] && <p className="stage-terrain-help">{hints[settings.mode]}</p>}
      {!stamp && !(group==="shape" && settings.autoSculpt) && <label className="stage-terrain-field"><span>{tr("笔画", "Stroke")}</span><select aria-label={tr("笔画方式", "Stroke input")} value={settings.inputMode}
        onChange={e => change({ inputMode: e.target.value as TerrainBrushSettings["inputMode"] })}>
        <option value="brush">{tr("涂抹", "Brush")}</option><option value="line">{tr("画线", "Line")}</option><option value="stamp">{tr("点放", "Stamp")}</option>
        <option value="pen">{tr("钢笔折线","Pen polyline")}</option><option value="radius">{tr("从中心拉半径","Drag radius")}</option>
        {(settings.mode === "water" || settings.mode === "erase-water") && <option value="area">{tr("圈画区域", "Outline area")}</option>}
      </select></label>}
      {settings.mode !== "place-preset" && <TerrainRange label={group === "water" ? tr("宽度 / m", "Width / m") : tr("直径 / m", "Diameter / m")} value={settings.diameter} min={.5} max={160} step={.5} onChange={diameter => change({ diameter })} />}
      {(settings.mode === "scatter" || settings.mode === "plant-mix") && <>
        <TerrainRange label={tr("散布密度", "Scatter density")} value={Math.round((settings.density ?? .35) * 100)} min={1} max={100} step={1}
          suffix="%" onChange={v => change({ density: v / 100 })} />
        <TerrainNumber label={tr("最小间距 / m", "Min. spacing / m")} value={settings.spacing ?? 3} min={.25} max={100} step={.25} onChange={spacing => change({ spacing })} />
        <TerrainRange label={tr("大小与朝向变化", "Size and angle variation")} value={Math.round((settings.variation ?? .35) * 100)} min={0} max={100} step={1} suffix="%" onChange={v => change({ variation: v / 100 })} />
      </>}
      {(group === "shape" || settings.mode === "paint") && <TerrainRange label={tr("边缘柔和度", "Edge softness")} value={Math.round((settings.falloff ?? .65) * 100)} min={0} max={100} step={1} suffix="%" onChange={v => change({ falloff: v / 100 })} />}
      {(settings.mode === "level" || (settings.mode === "water" && !waterBrush)) && <>
        <TerrainNumber label={settings.mode === "water" ? tr("水位 / m", "Water level / m") : tr("目标高度 / m", "Target height / m")}
          value={settings.targetHeight ?? 0} min={-10000} max={10000} step={.1} onChange={targetHeight => change({ targetHeight })} />
        <button type="button" className="btn secondary sm stage-terrain-pick" aria-pressed={settings.pickHeight}
          onClick={() => change({ pickHeight: !settings.pickHeight })}><Pipette size={14} />{settings.pickHeight ? tr("点击地形吸取高度…", "Click terrain to pick height…") : tr("吸取高度", "Pick height")}</button>
      </>}
      {settings.mode === "terrace" && <TerrainNumber label={tr("台阶高度 / m", "Step height / m")} value={settings.stepHeight ?? 1} min={.05} max={100} step={.05} onChange={stepHeight => change({ stepHeight })} />}
      {(group === "surface" || group === "paving") && palette.length > 0 && <label className="stage-terrain-field">
        <span>{tr("场景材质", "Scene material")}</span><select aria-label={tr("场景地表材质", "Scene surface material")}
          value={palette.findIndex(m => settings.mode === "paint" && settings.material && materialKey(m) === materialKey(settings.material))}
          onChange={e => { const material = palette[Number(e.target.value)];
            if (material) change({ mode: "paint", material, inputMode: "brush" }); }}>
          <option value={-1} disabled>{tr("选择已有材质", "Choose existing material")}</option>
          {palette.map((m, i) => <option key={materialKey(m)} value={i}>{m.name.replaceAll("_", " ")}</option>)}
        </select></label>}
      {waterBrush && <TerrainNumber label={tr("水位相对落笔点 / m", "Water level above contact / m")}
        value={settings.waterlineOffset ?? -Math.min(.15, settings.diameter * .01)}
        min={-100} max={100} step={.05} onChange={waterlineOffset => change({ waterlineOffset })} />}
      {settings.inputMode === "area" && <p className="stage-terrain-help">
        {tr("按住左键沿边界描一圈，松开自动闭合并填充。", "Hold and trace the boundary. Release to close and fill it.")}</p>}
      {(settings.mode === "water" || waterBrush) && <label className="stage-terrain-field"><span>{tr("水面颜色", "Water colour")}</span><input type="color" value={settings.waterColor}
        aria-label={tr("水面颜色", "Water colour")} onChange={e => change({ waterColor: e.target.value })} /></label>}
    </fieldset>
    {settings.inputMode==="pen" ? <p className="stage-terrain-help">{tr("逐点单击，双击或 Enter 完成，Esc 取消。水笔可点回起点闭合。","Click vertices, then double-click or press Enter to finish. Esc cancels. Return to the first point to close a water outline.")}</p>
    : settings.inputMode==="radius" ? <p className="stage-terrain-help">{tr("在中心按下，向外拖动确定半径，松开保存。","Press at the center, drag to set the radius and release to save.")}</p> : stamp ? <p className="stage-terrain-help">{tr("在地面上按住预览，拖动定位，松开左键放置。", "Press to preview, drag to position, then release to place.")}</p> : <p className="stage-terrain-help">{tr("拖动预览 · 松开左键保存 · Esc 取消", "Drag to preview · Release to save · Esc to cancel")}</p>}
    {settings.mode !== "place-preset" && <p className="stage-terrain-help">{tr("右键 / 触控板导航；[ / ] 调整直径；抬高时按 Shift 挖低；Alt 单击吸取高度。", "Navigate with right mouse / trackpad; [ / ] resize; Shift lowers while raising; Alt-click picks height.")}</p>}
    </>}
    {busy && <p className="stage-terrain-help" role="status">{tr("正在更新地形…", "Updating terrain…")}</p>}
    {onCancel && <button className="btn secondary sm" type="button" onClick={onCancel}>{tr("取消计算", "Cancel calculation")}</button>}
    {notice && <p className="stage-terrain-help" role="status">{notice}</p>}
    {error && <p className="stage-terrain-error" role="alert">{error}</p>}
  </section>;
}

type NumberProps = { label: string; value: number; min: number; max: number; step: number; disabled?: boolean; onChange(value: number): void };
export function TerrainNumber({ label, value, min, max, step, disabled, onChange }: NumberProps) {
  const [text, setText] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => { if (!focused.current) setText(String(value)); }, [value]);
  const commit = () => {
    const number = Number(text);
    if (text.trim() && Number.isFinite(number)) { const next = Math.max(min, Math.min(max, number)); setText(String(next)); onChange(next); }
    else setText(String(value));
  };
  return <label className="stage-terrain-field"><span>{label}</span><input aria-label={label} type="number" value={text} min={min} max={max} step={step} disabled={disabled}
    onFocus={() => { focused.current = true; }}
    onChange={e => {
      const next = e.target.value; setText(next);
      // Update the brush before focus moves into the viewport; preserve an unfinished number while typing.
      if (next.trim() && Number.isFinite(Number(next))) onChange(Math.max(min, Math.min(max, Number(next))));
    }} onBlur={() => { focused.current = false; commit(); }}
    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }} /></label>;
}
function TerrainRange({ label, value, min, max, step, onChange, suffix = "" }: NumberProps & { suffix?: string }) {
  return <div className="stage-terrain-range"><TerrainNumber label={`${label}${suffix ? ` ${suffix}` : ""}`} value={value} min={min} max={max} step={step} onChange={onChange} />
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} /></div>;
}
