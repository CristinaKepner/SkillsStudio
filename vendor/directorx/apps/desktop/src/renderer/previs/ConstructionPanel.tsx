import { STAGE_PATH_PRESETS } from "@dx/previs";
import { defaultTerrainBrushSettings, TerrainNumber, type TerrainBrushSettings } from "./TerrainPanel";
import { PathStyleCards } from "./PathStyleCards";

type Preset = (typeof STAGE_PATH_PRESETS)[number];
function choosePreset(settings: TerrainBrushSettings, preset: Preset): TerrainBrushSettings {
  return { ...settings, handleMode:undefined,mode: "draw-path", prefabId: preset.id, pathWidth: preset.width, wallHeight: preset.wallHeight,
    diameter: Math.max(.5, preset.width), pickHeight: false, fitRoadbed:settings.fitRoadbed??true,openWalls:settings.openWalls??true };
}
export const defaultConstructionSettings = () => choosePreset(defaultTerrainBrushSettings(), STAGE_PATH_PRESETS[0]!);

export function ConstructionPanel({ settings, onChange, tr, busy }: {
  settings: TerrainBrushSettings; onChange(settings: TerrainBrushSettings): void;
  tr(zh: string, en: string): string; busy: boolean;
}) {
  const selected = STAGE_PATH_PRESETS.find(p => p.id === settings.prefabId)!;
  const erase=settings.mode==="erase-path";
  const wall = selected.kind === "wall";
  return <fieldset disabled={busy} aria-label={tr("绘制道路与墙", "Draw roads and walls")}>
      <div className="stage-terrain-modes stage-construction-kinds" role="group" aria-label={tr("构件类型", "Structure type")}>
        {(["road", "wall"] as const).map(kind => <button type="button" key={kind} aria-pressed={!settings.handleMode && !erase && selected.kind === kind}
          onClick={() => { if (erase || settings.handleMode || kind !== selected.kind) onChange(choosePreset(settings, STAGE_PATH_PRESETS.find(p => p.kind === kind)!)); }}>
          {kind === "road" ? tr("道路", "Road") : tr("墙与围栏", "Walls & fences")}</button>)}
        <button type="button" aria-pressed={erase} onClick={()=>onChange({...settings,mode:"erase-path",handleMode:undefined,diameter:4,inputMode:"brush"})}>{tr("局部擦除","Erase segment")}</button>
        <button type="button" aria-pressed={!!settings.handleMode} onClick={()=>onChange({...settings,mode:"draw-path",inputMode:"brush",handleMode:"move"})}>{tr("调整道路","Edit road")}</button>
      </div>
      {settings.handleMode ? <>
        <label className="stage-terrain-field"><span>{tr("把手","Handle")}</span><select value={settings.handleMode} onChange={e=>onChange({...settings,handleMode:e.target.value as TerrainBrushSettings["handleMode"]})}>
          <option value="move">{tr("移动控制点","Move control point")}</option><option value="height">{tr("抬高或压低控制点","Raise or lower point")}</option><option value="width">{tr("调整路段宽度","Adjust segment width")}</option>
        </select></label>
        <p className="stage-terrain-help">{tr("拖动视口中的控制点。高程把手上下拖动，路宽把手向右加宽、向左缩窄。松开保存，Esc 取消。","Drag a handle in the viewport. Drag vertically for elevation or horizontally for segment width. Release to save, Esc to cancel.")}</p>
      </> : erase ? <>
        <TerrainNumber label={tr("橡皮直径 / m","Eraser diameter / m")} min={.5} max={160} step={.5} value={settings.diameter} onChange={diameter=>onChange({...settings,diameter})}/>
        <p className="stage-terrain-help">{tr("点按或拖过道路、围墙或绿篱的中心线，擦去碰到的区段。","Click or drag across a road, wall or hedge centerline to erase that section.")}</p>
      </> : <>
      <PathStyleCards key={selected.kind} selected={selected} tr={tr} onSelect={preset => {
        if (preset.id !== selected.id) onChange(choosePreset(settings, preset));
      }} />
      <label className="stage-terrain-field"><span>{tr("路径", "Path")}</span><select value={settings.inputMode}
        onChange={e => onChange({ ...settings, inputMode: e.target.value as TerrainBrushSettings["inputMode"] })}>
        <option value="brush">{tr("自由拖绘", "Freehand")}</option><option value="line">{tr("直线", "Straight line")}</option><option value="pen">{tr("钢笔折线","Pen polyline")}</option>
      </select></label>
      <TerrainNumber label={wall ? tr("墙厚 / m", "Thickness / m") : tr("道路全宽 / m", "Road width / m")}
        min={wall ? .1 : .5} max={wall ? 5 : 64} step={.1} value={settings.pathWidth ?? selected.width}
        onChange={pathWidth => onChange({ ...settings, pathWidth, diameter: Math.max(.5, pathWidth) })} />
      {wall && <TerrainNumber label={tr("墙高 / m", "Height / m")} min={.2} max={12} step={.1}
        value={settings.wallHeight ?? selected.wallHeight ?? 1} onChange={wallHeight => onChange({ ...settings, wallHeight })} />}
      {!wall && <label className="stage-terrain-field"><span>{tr("贴合路床","Grade roadbed")}</span><input type="checkbox" checked={!!settings.fitRoadbed}
        onChange={e=>onChange({...settings,fitRoadbed:e.target.checked})}/></label>}
      {!wall && settings.fitRoadbed && <TerrainNumber label={tr("路面高差 / m","Deck offset / m")} min={-12} max={60} step={.25}
        value={settings.roadOffset??0} onChange={roadOffset=>onChange({...settings,roadOffset})}/>}
      <label className="stage-terrain-field"><span>{tr("道路穿墙时开口","Open walls at road crossings")}</span><input type="checkbox" checked={!!settings.openWalls}
        onChange={e=>onChange({...settings,openWalls:e.target.checked})}/></label>
      {settings.inputMode==="pen" ? <p className="stage-terrain-help">{tr("逐点单击构件转折点，双击或 Enter 完成，Esc 取消。","Click corners, then double-click or press Enter to finish. Esc cancels.")}</p> : <p className="stage-terrain-help">{tr("在地面按住左键拖绘，松手完成。靠近同款构件的端点可接着画，Esc 取消本笔。",
        "Drag on the ground and release to finish. Start at a matching endpoint to extend it. Esc cancels the stroke.")}</p>}
      </>}
  </fieldset>;
}
