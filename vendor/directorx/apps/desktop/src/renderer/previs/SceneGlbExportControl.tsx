import { useRef, useState } from "react";
import type { SceneGlbOptions } from "./scene-glb";
import "./scene-glb-export.css";

export type SaveGlb = (options:SceneGlbOptions)=>Promise<string|null>;
export function SceneGlbExportControl({language,disabled,onSave}:{language:string;disabled?:boolean;onSave:SaveGlb}) {
  const tr=(zh:string,en:string)=>language==="zh" ? zh : en;
  const [scope,setScope]=useState<SceneGlbOptions["scope"]>("terrain");
  const [water,setWater]=useState(true), [dressing,setDressing]=useState(false);
  const [working,setWorking]=useState(false), [status,setStatus]=useState("");
  const active=useRef(false);
  async function save() {
    if(active.current || disabled)return;
    active.current=true;setWorking(true);setStatus("");
    try {
      const name=await onSave({scope,water,dressing});
      if(name)setStatus(tr("已保存 "+name,"Saved "+name));
    } catch(error) {
      setStatus(String(error).includes("glb-empty-selection") ? tr("所选范围没有可见几何，请更改范围或显示地面。","The selection has no visible geometry. Change the scope or show the ground.")
        : tr("GLB 导出失败。","GLB export failed. ")+String(error));
    } finally {active.current=false;setWorking(false);}
  }
  return <fieldset className="stage-glb-export" disabled={working||disabled} aria-label={tr("三维模型导出","3D model export")}>
    <label>{tr("模型范围","Model scope")}<select value={scope} onChange={e=>setScope(e.target.value as typeof scope)}>
      <option value="terrain">{tr("地形","Terrain")}</option><option value="scene">{tr("完整场次 · 当前帧","Full scene · current frame")}</option>
    </select></label>
    <label><input type="checkbox" checked={water} onChange={e=>setWater(e.target.checked)}/>{tr("包含水面","Include water")}</label>
    {scope==="terrain" && <label><input type="checkbox" checked={dressing} onChange={e=>setDressing(e.target.checked)}/>{tr("包含布景道具与构件","Include set dressing and structures")}</label>}
    <button type="button" data-testid="stage-export-glb" className="btn secondary sm" onClick={()=>void save()}>{working ? tr("正在准备 GLB…","Preparing GLB…") : tr("另存为 GLB…","Save GLB as…")}</button>
    {status && <p role="status">{status}</p>}
  </fieldset>;
}
