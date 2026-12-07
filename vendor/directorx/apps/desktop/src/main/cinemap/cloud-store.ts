// Only the stage backend can read the private release. Model calls select catalog IDs.
import { execFile } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { Vec3 } from "@dx/previs";

const bucket = "oss-ali-sh-directorx-prod-01";
const release = "8cf146fc4a-v1";
const prefix = "cinemap/releases/" + release;
const indexHash = "ab6fd61bb6ae6389f05b7c669698f64a91828d2afe25f84e42411a03bda2922e";
const cache = join(process.env.DX_STUDIO_ASSET_CACHE || join(process.env.DX_USER_DATA || homedir(), "cinemap-cloud-cache"), release);
const execute = promisify(execFile);
type Credentials = {accessKeyId: string; accessKeySecret: string; securityToken?: string};
interface CloudFile {file: string; sha256: string; bytes: number}
export interface CloudEntry extends CloudFile {
  id: string; name: string; nameEn?: string; aliases?: string[]; category: string; kind: string;
  sizeMeters?: Vec3; boundsMeters?: [Vec3,Vec3]; meshSha256?: string; preview?: CloudFile; description?: string;
}
async function credentials(): Promise<Credentials> {
  const accessKeyId = process.env.DIRECTORX_OSS_ACCESS_KEY_ID;
  const accessKeySecret = process.env.DIRECTORX_OSS_ACCESS_KEY_SECRET;
  if (accessKeyId && accessKeySecret) return {accessKeyId, accessKeySecret, securityToken:process.env.DIRECTORX_OSS_SESSION_TOKEN};
  if (process.platform === "darwin") {
    try {
      const {stdout} = await execute("/usr/bin/security", ["find-generic-password","-s","studio.skillslab.directorx.cinemap-oss","-a",bucket,"-w"], {timeout:12000,maxBuffer:16384});
      const item: Credentials = JSON.parse(Buffer.from(stdout.trim(),"base64").toString("utf8"));
      if (item.accessKeyId && item.accessKeySecret) return item;
    } catch { /* Show connection instructions without returning keychain output. */ }
  }
  throw new Error("请配置云资产库的 OSS 只读凭据 / Configure the DirectorX OSS read credentials.");
}
const pending = new Map<string,Promise<Buffer>>();
function verified(data:Buffer, item:CloudFile) {
  return data.length === item.bytes && createHash("sha256").update(data).digest("hex") === item.sha256;
}
async function download(item:CloudFile) {
  const disk = join(cache,item.sha256);
  const cached = await readFile(disk).catch(() => undefined);
  if (cached && verified(cached,item)) return cached;
  const auth = await credentials(), date = new Date().toUTCString(), key = prefix + "/" + item.file;
  const sts = auth.securityToken ? "x-oss-security-token:" + auth.securityToken + "\n" : "";
  const signature = createHmac("sha1",auth.accessKeySecret).update("GET\n\n\n" + date + "\n" + sts + "/" + bucket + "/" + key).digest("base64");
  const headers: Record<string,string> = {Date:date,Authorization:"OSS " + auth.accessKeyId + ":" + signature};
  if (auth.securityToken) headers["x-oss-security-token"] = auth.securityToken;
  const response = await fetch("https://" + bucket + ".oss-cn-shanghai.aliyuncs.com/" + key, {headers,redirect:"error",signal:AbortSignal.timeout(90_000)});
  if (!response.ok) { await response.body?.cancel(); throw new Error("云资产读取失败 / OSS GET " + response.status); }
  const advertised = response.headers.get("content-length");
  const reader = response.body?.getReader();
  if (!reader || (advertised !== null && Number(advertised) !== item.bytes)) {
    await reader?.cancel(); throw new Error("云资产文件长度不符 / Unexpected OSS object size");
  }
  const chunks:Uint8Array[] = [];
  let total=0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > item.bytes) { await reader.cancel(); throw new Error("Oversized OSS object"); }
    chunks.push(value);
  }
  const data = Buffer.concat(chunks);
  if (!verified(data,item)) throw new Error("云资产校验失败 / OSS asset checksum mismatch");
  await mkdir(cache,{recursive:true,mode:0o700});
  const temp = disk + "." + randomUUID() + ".part";
  try { await writeFile(temp,data,{flag:"wx",mode:0o600}); await rename(temp,disk); }
  finally { await rm(temp,{force:true}); }
  return data;
}
function content(item:CloudFile) {
  const active = pending.get(item.sha256);
  if (active) return active;
  const request = download(item).finally(()=>pending.delete(item.sha256));
  pending.set(item.sha256,request);
  return request;
}
/** Only the app's pinned, immutable scene bundles can be read through this entry point. */
export function readScenePackage(item: CloudFile): Promise<Buffer> {
  if (!/^[a-f0-9]{64}$/.test(item.sha256) || item.file !== "scene-packages/"+item.sha256+".zip" ||
    !Number.isSafeInteger(item.bytes) || item.bytes <= 0 || item.bytes > 90*1024*1024) throw new Error("Invalid cloud scene descriptor");
  return content(item);
}
let listing:Promise<Map<string,CloudEntry>> | undefined;
function catalog() {
  listing ??= content({file:"index.json",sha256:indexHash,bytes:1837440}).then(buffer=>{
    const manifest = JSON.parse(buffer.toString("utf8"));
    if (manifest.format !== "directorx.cinemap-library/1" || manifest.release !== release || !Array.isArray(manifest.entries)) throw new Error("Invalid Cinemap release");
    const result = new Map<string,CloudEntry>();
    for (const item of manifest.entries as CloudEntry[]) {
      if (!/^[a-f0-9]{64}$/.test(item.sha256) || item.file !== "blobs/"+item.sha256+(item.kind==="terrain"?".json.gz":".glb") ||
          !Number.isSafeInteger(item.bytes) || item.bytes < 1 || item.bytes > 128*1024*1024 || result.has(item.id)) throw new Error("Invalid Cinemap asset");
      result.set(item.id,item);
    }
    return result;
  }).catch(err=>{listing=undefined;throw err;});
  return listing;
}
export async function searchCloudAssets(query="",offset=0,limit=40,kind="") {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const entries = [...(await catalog()).values()].filter(row => {
    if (kind && row.kind !== kind) return false;
    const text = [row.id,row.name,row.nameEn,row.category,...(row.aliases ?? [])].join(" ").toLowerCase();
    return words.every(word=>text.includes(word));
  });
  const start = Number.isSafeInteger(offset) ? Math.max(0,offset) : 0;
  const count = Number.isSafeInteger(limit) ? Math.max(1,Math.min(100,limit)) : 40;
  return {total:entries.length,entries:entries.slice(start,start+count)};
}
export async function readCloudAsset(id:string) {
  const entry = (await catalog()).get(id);
  if (!entry) throw new Error("云资产不存在 / Unknown cloud asset ID");
  return {entry,bytes:await content(entry)};
}

export async function readCloudPreview(id:string):Promise<string|null> {
  const entry = (await catalog()).get(id);
  if (!entry) throw new Error("云资产不存在 / Unknown cloud asset ID");
  const preview = entry.preview;
  if (!preview) return null;
  const match = /^previews\/([a-f0-9]{64})\.(webp|jpg)$/.exec(preview.file);
  if (!match || match[1] !== preview.sha256 || !Number.isSafeInteger(preview.bytes) ||
      preview.bytes <= 0 || preview.bytes > 4*1024*1024) throw new Error("Invalid Cinemap preview");
  const image = await content(preview);
  return "data:image/" + (match[2] === "jpg" ? "jpeg" : "webp") + ";base64," + image.toString("base64");
}
