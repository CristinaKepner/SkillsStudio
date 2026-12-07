import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";

export function glbFilename(name:string) {
  const stem=name.replace(/[\\/:*?"<>|\u0000-\u001f]/g," ").trim().replace(/[. ]+$/,"").slice(0,96) || "Scene";
  return (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem) ? "_"+stem : stem)+".glb";
}
/** Commit a valid GLB container via a same-directory temporary file. The native picker owns the destination. */
export async function saveSceneGlb(target:string,bytes:ArrayBuffer) {
  const buffer=Buffer.from(bytes);
  if(buffer.length<20 || buffer.length>512*1024*1024 || buffer.toString("ascii",0,4)!=="glTF" ||
    buffer.readUInt32LE(4)!==2 || buffer.readUInt32LE(8)!==buffer.length || buffer.readUInt32LE(16)!==0x4e4f534a ||
    buffer.readUInt32LE(12)>buffer.length-20)throw new Error("invalid-glb");
  if(extname(target).toLowerCase()!==".glb")throw new Error("glb-extension-required");
  const temporary=join(dirname(target),".directorx-"+randomUUID()+".tmp");
  try {
    await writeFile(temporary,buffer,{flag:"wx"});
    await rename(temporary,target);
  } finally {await rm(temporary,{force:true});}
  return basename(target);
}
