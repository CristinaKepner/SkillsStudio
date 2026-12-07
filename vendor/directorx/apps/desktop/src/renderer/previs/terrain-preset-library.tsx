import { useState } from "react";
import { TERRAIN_PREFABS, type TerrainPresetChoice } from "@dx/previs";
import { cinemapCards } from "./terrain-catalog/cinemap-cards";
export { terrainPresetChoices, type TerrainPresetChoice, type TerrainCategory } from "@dx/previs";

const plantGroups = [
  ["mixed", "混合", "Mixes"], ["trees", "树木", "Trees"], ["shrubs", "灌木", "Shrubs"],
  ["flowers", "花草", "Flowers and grasses"], ["rocks", "山石", "Rocks"], ["other", "其他", "Other"],
] as const;
const mixThumbnails = import.meta.glob("./terrain-catalog/mixes/*.webp", { eager: true, import: "default" }) as Record<string, string>;

const prefabThumbnailOrder = new Map([...TERRAIN_PREFABS].map(p => p.id).sort().map((id, i) => [id, i]));
const prefabSheet = new URL("./terrain-catalog/prefab-thumbnails.png", import.meta.url).href;
function prefabThumbnailStyle(id: string) {
  const index = prefabThumbnailOrder.get(id)!;
  const rows = Math.ceil(prefabThumbnailOrder.size / 10);
  return { backgroundImage: `url(${prefabSheet})`, backgroundSize: `1000% ${rows * 100}%`,
    backgroundPosition: `${(index % 10) * 100 / 9}% ${Math.floor(index / 10) * 100 / (rows - 1)}%` };
}
function cssMaterialColor(color: readonly number[]) {
  return `rgb(${color.slice(0, 3).map(v => Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055))).join(" ")})`;
}
export function TerrainPresetLibrary({ choices, selection, language, choose }: {
  choices: TerrainPresetChoice[]; selection?: string; language: string; choose(p: TerrainPresetChoice): void;
}) {
  const [search, setSearch] = useState("");
  const [plantFilter, setPlantFilter] = useState("all");
  const zh = language === "zh";
  const query = search.trim().toLowerCase();
  const showPlantGroups = choices[0]?.category === "vegetation";
  const matches = choices.filter(p => (!showPlantGroups || plantFilter === "all" || p.plantGroup === plantFilter) &&
    [p.zh, p.en, p.id].some(v => v.toLowerCase().includes(query)));
  const searchLabel = zh ? "搜索模板" : "Search presets";
  return <div className="stage-terrain-library">
    <input type="search" aria-label={searchLabel} placeholder={searchLabel} value={search} onChange={event => setSearch(event.target.value)} />
    {showPlantGroups && <select aria-label={zh ? "植被分类" : "Plant group"} value={plantFilter} onChange={e => setPlantFilter(e.target.value)}>
      <option value="all">{zh ? "全部植被" : "All plants"}</option>
      {plantGroups.map(([group, cn, en]) => <option key={group} value={group}>{zh ? cn : en}</option>)}
    </select>}
    <div className="stage-terrain-cards" role="group" aria-label={zh ? "地形编辑模板" : "Terrain editor presets"}>
      {matches.map(p => {
        const card = p.cardId ? cinemapCards[p.cardId] : undefined;
        const thumbnail = p.plantMix ? mixThumbnails["./terrain-catalog/mixes/" + p.plantMix + ".webp"] : card?.thumbnail;
        const source = p.unavailable ? (zh ? "未取得模型文件" : "Model file unavailable")
          : p.plantMix ? (zh ? "Cinemap 原版物种配方 · 混合散布" : "Original Cinemap species recipe · scatter brush")
          : p.waterProfile && p.prefabId ? (zh ? "手绘水域或放置 Cinemap 原版模型" : "Draw water or place the original Cinemap model")
          : p.prefabId?.startsWith("plant-kit-") ? (zh ? "Cinemap 原版 GLB · 模型预览" : "Original Cinemap GLB · model preview")
          : p.prefabId ? (zh ? "Cinemap 原生预制模型 · 原模型缩略图" : "Cinemap native model · model preview")
          : card ? (zh ? "Cinemap 参考图 · 导演台重建画笔" : "Cinemap reference image · DirectorX brush")
          : (zh ? "导演台基础材质" : "DirectorX basic material");
        return <button type="button" key={p.id} disabled={p.unavailable} aria-pressed={selection === p.id} title={`${zh ? p.zh : p.en} · ${source}`}
          onClick={() => choose(p)}>
          {thumbnail ? <img alt="" loading="lazy" src={thumbnail} /> : p.material ?
            <span className="stage-terrain-swatch" aria-hidden="true" style={{ backgroundColor: cssMaterialColor(p.material.color) }} /> : p.prefabId ?
            <span className="stage-terrain-prefab-thumb" aria-hidden="true" style={prefabThumbnailStyle(p.prefabId)} /> : null}
          <span>{zh ? p.zh : p.en}</span>
          {p.unavailable && <small>{zh ? "模型未取得" : "Model unavailable"}</small>}
        </button>;
      })}
    </div>
    {!matches.length && <p className="stage-terrain-help">{zh ? "没有匹配的模板" : "No matching presets"}</p>}
  </div>;
}
