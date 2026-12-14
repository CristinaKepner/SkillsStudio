import { loadL2Mannequin } from "./l2-mannequin";
import asset from "./assets/l2-mannequin.glb?inline";

export function prepareL2Mannequin(): Promise<void> {
  return loadL2Mannequin(async () =>
    Uint8Array.from(atob(asset.slice(asset.indexOf(",") + 1)), c => c.charCodeAt(0)).buffer,
  ).catch(error => { console.error("Could not prepare the built-in Alpha mannequin", error); });
}
