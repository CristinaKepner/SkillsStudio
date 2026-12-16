// Only the stage backend reads the release: with credentials, or through presigned links. Model calls select catalog IDs.
import { execFile } from "node:child_process";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const bucket = "oss-ali-sh-directorx-prod-01";
export const release = "8cf146fc4a-v1";
const prefix = "cinemap/releases/" + release;
const cache = join(process.env.DX_STUDIO_ASSET_CACHE || join(process.env.DX_USER_DATA || homedir(), "cinemap-cloud-cache"), release);
const execute = promisify(execFile);
type Credentials = {accessKeyId: string; accessKeySecret: string; securityToken?: string};
export interface CloudFile {file: string; sha256: string; bytes: number}
let keychainRequest: Promise<Credentials> | undefined;
let keychainExpires = 0;
async function credentials(): Promise<Credentials> {
  const accessKeyId = process.env.DIRECTORX_OSS_ACCESS_KEY_ID;
  const accessKeySecret = process.env.DIRECTORX_OSS_ACCESS_KEY_SECRET;
  if (accessKeyId && accessKeySecret) return {accessKeyId, accessKeySecret, securityToken:process.env.DIRECTORX_OSS_SESSION_TOKEN};
  if (process.platform !== "darwin") throw new Error("请配置云资产库的 OSS 只读凭据 / Configure the DirectorX OSS read credentials.");
  if (!keychainRequest || Date.now() >= keychainExpires) {
    keychainExpires = Date.now() + 60_000;
    keychainRequest = execute("/usr/bin/security", ["find-generic-password","-s","studio.skillslab.directorx.cinemap-oss","-a",bucket,"-w"], {timeout:12000,maxBuffer:16384})
      .then(({stdout}) => {
        const item: Credentials = JSON.parse(Buffer.from(stdout.trim(),"base64").toString("utf8"));
        if (!item.accessKeyId || !item.accessKeySecret) throw new Error("Missing credentials");
        return item;
      }).catch(() => {
        keychainRequest = undefined;
        throw new Error("请配置云资产库的 OSS 只读凭据 / Configure the DirectorX OSS read credentials.");
      });
  }
  return keychainRequest;
}
// Without credentials (every installed app), files come through presigned links that the host
// app's preview address publishes: its manifest names directorx/cinemap-<release>.json, which maps
// each release file to a link. The SHA-256 check below still decides what is accepted.
const linksKey = "directorx/cinemap-" + release + ".json";
let linkTable: Promise<Record<string,string>> | undefined;
async function json(url: string) {
  const response = await fetch(url, {redirect:"error", signal:AbortSignal.timeout(30_000)});
  if (!response.ok) { await response.body?.cancel(); throw new Error("HTTP " + response.status); }
  return response.json() as Promise<{kind?: string; release?: string; files?: Record<string,string>}>;
}
function links() {
  const base = String(process.env.DX_STUDIO_PREVIEW_URL || "").replace(/\/+$/, "");
  if (!/^https:\/\//.test(base)) return undefined;
  linkTable ??= (async () => {
    const address = /\/manifest\.json(\?|$)/.test(base) ? (await json(base)).files?.[linksKey] : base + "/" + linksKey;
    if (!address || !/^https:\/\//.test(address)) throw new Error("not published");
    const table = await json(address);
    if (table.kind !== "directorx.cinemap-links/1" || table.release !== release || !table.files) throw new Error("invalid links");
    return table.files;
  })().catch(error => {
    linkTable = undefined;
    throw new Error("云资产库暂时连不上，请检查网络后重试 / The stage asset library is unreachable (" + (error instanceof Error ? error.message : String(error)) + ")");
  });
  return linkTable;
}
async function source(key: string, file: string): Promise<{url: string; headers: Record<string,string>}> {
  let auth: Credentials;
  try { auth = await credentials(); } catch (error) {
    const table = links();
    if (!table) throw error;
    const url = (await table)[file];
    if (!url || !/^https:\/\//.test(url)) throw new Error("云资产不在已发布的链接中 / " + file + " is not published");
    return {url, headers:{}};
  }
  const date = new Date().toUTCString();
  const sts = auth.securityToken ? "x-oss-security-token:" + auth.securityToken + "\n" : "";
  const signature = createHmac("sha1",auth.accessKeySecret).update("GET\n\n\n" + date + "\n" + sts + "/" + bucket + "/" + key).digest("base64");
  const headers: Record<string,string> = {Date:date,Authorization:"OSS " + auth.accessKeyId + ":" + signature};
  if (auth.securityToken) headers["x-oss-security-token"] = auth.securityToken;
  return {url:"https://" + bucket + ".oss-cn-shanghai.aliyuncs.com/" + key, headers};
}
const pending = new Map<string,Promise<Buffer>>();
function verified(data:Buffer, item:CloudFile) {
  return data.length === item.bytes && createHash("sha256").update(data).digest("hex") === item.sha256;
}
async function download(item:CloudFile) {
  const disk = join(cache,item.sha256);
  const cached = await readFile(disk).catch(() => undefined);
  if (cached && verified(cached,item)) return cached;
  const {url, headers} = await source(prefix + "/" + item.file, item.file);
  const response = await fetch(url, {headers,redirect:"error",signal:AbortSignal.timeout(90_000)});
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
export function readPinnedOssFile(item:CloudFile) {
  const active = pending.get(item.sha256);
  if (active) return active;
  const request = download(item).finally(()=>pending.delete(item.sha256));
  pending.set(item.sha256,request);
  return request;
}
