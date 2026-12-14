import type { TerrainStroke } from "./terrain-edit";
import type { Vec3 } from "./types";

export const TERRAIN_STARTERS = [
  {id:"flat",zh:"平地",en:"Flat",color:[.48,.54,.45]},
  {id:"hills",zh:"自然 · 丘陵",en:"Nature · Rolling hills",color:[.41,.54,.33]},
  {id:"basin",zh:"水域 · 湖盆",en:"Water · Lake basin",color:[.42,.51,.35]},
  {id:"dunes",zh:"荒漠 · 沙丘",en:"Desert · Dunes",color:[.76,.63,.43]},
  {id:"tundra",zh:"寒地 · 冻原",en:"Cold · Tundra",color:[.77,.82,.82]},
  {id:"farmland",zh:"乡村 · 田垄",en:"Rural · Fields",color:[.54,.60,.36]},
  {id:"city",zh:"城市 · 台基",en:"Urban · Terraces",color:[.60,.60,.58]},
] as const;
export type TerrainStarter = typeof TERRAIN_STARTERS[number]["id"];

/** Continuous seeded height field, evaluated in one frame across every tile. */
export function starterHeightField(stroke:TerrainStroke) {
  const kind=stroke.starter ?? "flat", base=stroke.targetHeight ?? stroke.points[0]![1];
  if (kind==="flat") return () => base;
  const [cx,,cz]=stroke.points[0]!, size=stroke.diameter, relief=stroke.relief ?? Math.min(12,size*.09);
  let state=stroke.seed ?? 1;
  const phase=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/0x100000000*2*Math.PI;};
  const a=phase(), b=phase(), c=phase(), cs=Math.cos(a),sn=Math.sin(a);
  return (x:number,z:number) => {
    const u=((x-cx)*cs+(z-cz)*sn)/size, v=((z-cz)*cs-(x-cx)*sn)/size;
    const rolling=.46*Math.sin(u*8+b)*Math.cos(v*7+c)+.22*Math.sin(v*17+b)*Math.cos(u*12+c);
    let h=rolling;
    switch(kind) {
      case "basin": h=.6-1.5*Math.exp(-13*(u*u+v*v))+.16*rolling; break;
      case "dunes": h=.43*Math.sin(35*u+2*Math.sin(7*v+b)+c)+.13*Math.sin(70*u+4*Math.sin(7*v+b)+2*c); break;
      case "tundra": h=.45*rolling+.08*Math.cos(40*v+c)*Math.sin(25*u+b); break;
      case "farmland": h=.22*rolling+.065*Math.cos(130*u+b); break;
      case "city": h=.12*(Math.tanh(12*Math.sin(10*u+b))+Math.tanh(12*Math.cos(8*v+c))); break;
    }
    return base+relief*h;
  };
}
export function starterColor(kind:TerrainStarter):Vec3 {
  return [...TERRAIN_STARTERS.find(p=>p.id===kind)!.color];
}
