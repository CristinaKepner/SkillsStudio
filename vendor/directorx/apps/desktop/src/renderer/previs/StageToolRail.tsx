import type { CSSProperties } from "react";
import { Clapperboard, Box, Camera, Layers3, Lightbulb, LibraryBig, MountainSnow, PersonStanding, Scan, Sun, UsersRound } from "lucide-react";

export type StageBrowserTool = "production" | "library" | "terrain" | "objects" | "characters" | "motions" | "assets" | "cameras" | "regions" | "lights" | "environment";
export function stageToolLabel(tool: StageBrowserTool, tr: (zh: string, en: string) => string) {
  return {
    production: tr("拍摄资料", "Production"), library: tr("资产库", "Asset library"), terrain: tr("地形", "Terrain"),
    objects: tr("对象", "Objects"), characters: tr("角色", "Characters"), motions: tr("动作", "Animations"), assets: tr("道具", "Props"),
    cameras: tr("机位", "Cameras"), regions: tr("区域", "Regions"), lights: tr("灯光", "Lights"),
    environment: tr("环境", "Environment"),
  }[tool];
}

/** The rail only opens tools; editing the stage still uses the shared scene operations. */
export function StageToolRail({ active, onSelect, tr, characterSelected = false, allowedTools, disabled = false }: {
  active: StageBrowserTool | null; onSelect: (tool: StageBrowserTool) => void; tr: (zh: string, en: string) => string; characterSelected?: boolean;
  allowedTools?: readonly StageBrowserTool[];
  disabled?: boolean;
}) {
  const tools = [
    ["library", LibraryBig], ["terrain", MountainSnow],
    ["objects", Layers3], ["characters", UsersRound], ["motions", PersonStanding], ["assets", Box],
    ["cameras", Camera], ["regions", Scan], ["lights", Lightbulb], ["environment", Sun], ["production", Clapperboard],
  ] as const;
  const visibleTools = tools.filter(([id]) => (id !== "motions" || characterSelected) && (!allowedTools || allowedTools.includes(id)));
  if (!visibleTools.length) return null;
  return <nav className="stage-tool-rail" aria-label={tr("片场工具", "Stage tools")}
    style={{ "--stage-tool-count": visibleTools.length } as CSSProperties}>
    {visibleTools.map(([id, Icon]) => <button key={id} type="button" data-testid={`stage-tool-${id}`}
      disabled={disabled}
      aria-label={stageToolLabel(id, tr)} title={stageToolLabel(id, tr)} aria-expanded={active === id}
      aria-controls={active === id ? "stage-browser-content" : undefined} aria-pressed={active === id}
      onClick={() => onSelect(id)}>
      <Icon size={21} strokeWidth={1.7} /><span>{id === "library" ? tr("资产库", "Assets") : stageToolLabel(id, tr)}</span>
    </button>)}
  </nav>;
}
