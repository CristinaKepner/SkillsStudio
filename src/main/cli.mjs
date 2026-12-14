#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { handleRpc } from './agent-bridge.mjs';
import { agentInstructions, agentTools } from './agent-tools.mjs';
import { digest } from './lab/agent.mjs';
import { registerLab } from './lab/ipc.mjs';
import { VIDEO_EXT } from './lab/footage.mjs';
import { findTools } from './media/tools.mjs';
import { gatewayBase, MEDIA_DEFAULTS } from './onboard.mjs';

const version = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version;
const resources = fileURLToPath(new URL('../../resources/', import.meta.url));
const usage = `skillslab mcp serve    Run the local MCP server over stdio
  SKILLSLAB_WORKSPACE  Project directory (default: ~/.skillslab)
  SKILLSLAB_BASE_URL   MossHub-compatible gateway URL
  SKILLSLAB_API_KEY    Media key. Paid requests run without confirmation or budget limits.
  SKILLSLAB_FFMPEG     Optional FFmpeg executable path`;

function localFile(root, rel) {
  if (!rel || typeof rel !== 'string' || path.isAbsolute(rel)) throw Error('Expected a relative file path.');
  const file = fs.realpathSync(path.resolve(root, rel));
  const relative = path.relative(fs.realpathSync(root), file);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative) || !fs.statSync(file).isFile()) {
    throw Error('Expected a file inside the workspace.');
  }
  return file;
}

function server(env) {
  const dir = path.resolve(env.SKILLSLAB_WORKSPACE || path.join(os.homedir(), '.skillslab'));
  fs.mkdirSync(dir, { recursive: true });
  const workspace = fs.realpathSync(dir);
  const mineRoot = () => path.join(workspace, 'skills');
  const key = env.SKILLSLAB_API_KEY?.trim();
  const mediaBaseURL = gatewayBase(env.SKILLSLAB_BASE_URL);
  const models = {
    imageModel: env.SKILLSLAB_IMAGE_MODEL || MEDIA_DEFAULTS.imageModel,
    videoModel: env.SKILLSLAB_VIDEO_MODEL || MEDIA_DEFAULTS.videoModel,
    videoResolution: env.SKILLSLAB_VIDEO_RESOLUTION || MEDIA_DEFAULTS.videoResolution,
    listenModel: env.SKILLSLAB_LISTEN_MODEL ?? MEDIA_DEFAULTS.listenModel,
  };
  const values = { workspace, mediaBaseURL, ...models };
  const settings = { get: name => values[name], mediaKeys: () => key ? [key] : [] };
  const tools = findTools({ ffmpeg: env.SKILLSLAB_FFMPEG });
  const lab = registerLab({ settings, resources, mineRoot, version, tools: () => tools, net: { fetch }, emit() {} });
  let client = 'Agent';
  const deps = {
    headless: true, version, digest, client: () => client, call: lab.call, catalog: lab.catalog,
    environment: { workspace, models, ffmpeg: !!tools.ffmpeg },
    canGenerate: () => !!(key && mediaBaseURL),
    ffmpeg: () => tools.ffmpeg,
    abs: rel => lab.store().abs(rel),
    localFile: rel => localFile(workspace, rel),
    addFootage: (id, rel) => {
      const file = localFile(workspace, rel);
      if (!VIDEO_EXT.test(file)) throw Error('Expected a video file.');
      return lab.importFootage(id, file);
    },
    readSkill: rel => {
      const file = rel.startsWith('mine:') ? localFile(mineRoot(), rel.slice(5)) : localFile(resources, rel);
      return fs.readFileSync(file, 'utf8');
    },
  };
  return {
    tools: agentTools(deps), info: { name: 'skillslab', version }, instructions: agentInstructions(true),
    onClient: info => { client = String(info.title || info.name || 'Agent').slice(0, 60); },
  };
}

async function serve(ctx) {
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of lines) {
    if (!line.trim()) continue;
    let msg;
    let response;
    try {
      msg = JSON.parse(line);
      response = await handleRpc(msg, ctx);
    } catch (err) {
      const error = err instanceof SyntaxError ? { code: -32700, message: 'Parse error' } : { code: -32603, message: 'Internal error' };
      response = { jsonrpc: '2.0', id: msg?.id ?? null, error };
    }
    if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
  }
}

const args = process.argv.slice(2);
if (args.length === 2 && args[0] === 'mcp' && args[1] === 'serve') await serve(server(process.env));
else if (args.length === 1 && args[0] === '--version') console.log(version);
else if (!args.length || args[0] === '--help') console.log(usage);
else { console.error(usage); process.exitCode = 2; }
