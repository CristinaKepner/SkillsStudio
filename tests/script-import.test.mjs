import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { registerLab } from '../src/main/lab/ipc.mjs';
import { parseScript, scriptTemplate } from '../src/main/lab/script-import.mjs';
import { keyframePrompt, clipPrompt } from '../src/main/lab/produce.mjs';
import { LabStore } from '../src/main/lab/store.mjs';

test('original Chinese columns, CSV quoting, default duration and separate opening frame', () => {
  const {plan} = parseScript('﻿镜号,场景,画面与动作,景别,机位,运镜,人物,对白与声音\r\n01,机舱,"指针,下降\n手握紧",CU,平视,推近,小林,"小林说""收起""；随后蜂鸣"\r\n', '试镜');
  const [s] = plan.shots;
  assert.equal(s.n, 1); assert.equal(s.seconds, 5); assert.equal(s.what,'指针,下降\n手握紧'); assert.equal(s.camera,'平视；推近');
  assert.ok(clipPrompt(plan,s,'中文').includes('小林说"收起"；随后蜂鸣'));
  const example = parseScript(scriptTemplate,'例子').plan;
  assert.ok(keyframePrompt(example,example.shots[0],'16:9').includes('指针停在红区外一格'));
  assert.ok(!clipPrompt(example,example.shots[0],'中文').includes('指针停在红区外一格'));
  for (const csv of ['镜号,画面与动作\n2,a', '镜号,画面与动作\n1,"unfinished', '镜号,画面与动作,时长\n1,a,20', '镜号,画面与动作,首帧图片\n1,a,../a.png']) assert.throws(()=>parseScript(csv,'x'));
});

test('CSV import uses selected attachments, costs nothing and refuses even model-returned script edits', async t => {
  const ws = await fs.mkdtemp(path.join(os.tmpdir(),'script-mode-')); t.after(()=>fs.rm(ws,{recursive:true,force:true}));
  const csv = path.join(ws,'原稿.csv'), png = path.join(ws,'input.png');
  const original = '镜号,场景,画面与动作,人物,首帧图片,角色参考图,场景参考图\n1,机舱,手握紧,小林,input.png,input.png,input.png';
  await fs.writeFile(csv,original); await fs.writeFile(png,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jkoQAAAAASUVORK5CYII=', 'base64'));
  const dialogs = [[csv],[],[csv],[png]], endpoints = new Map(); let modelCalls=0;
  const messages = { stream: () => { modelCalls++; return {on(){}, finalMessage:async()=>({content:[{type:'text',text: JSON.stringify({reply:'改写完毕',edits:[{type:'remove_shot',n:1},{type:'replan',stage:'director'},{type:'set_brief',fields:'{"ratio":"1:1"}'},{type:'set_shot',n:1,fields:'{"what":"wrong"}'},{type:'set_asset',fields:'{"kind":"characters","id":"c1","look":"灰色手套","name":"不许改名"}'}],proposals:[{what:'clips',shots:[1],label:'生成第1镜'}]})}]})}; } };
  registerLab({handle:(n,fn)=>endpoints.set(n,fn),win:()=>null,settings:{get:k=>k==='workspace'?ws:k==='webSearch'?false:''},resources:path.resolve('resources'),client:()=>({messages,beta:{messages}}),emit(){},dialog:{showOpenDialog:async()=>{const filePaths=dialogs.shift();return {canceled:!filePaths.length,filePaths};}}});
  const call = (name,...args)=>endpoints.get('lab:'+name)(...args);
  assert.equal(await call('importScript','9:16'),null); assert.equal(call('list').length,0);
  const p = await call('importScript','9:16'); assert.equal(modelCalls,0);assert.equal(p.ratio,'9:16');assert.equal(p.duration,5);
  const store = new LabStore(ws);assert.equal(await fs.readFile(store.abs(p.importedScript.original),'utf8'),original);
  for(const rel of [p.assets.keyframes[1],p.assets.characters.c1,p.assets.settings.s1]) assert.deepEqual(await fs.readFile(store.abs(rel)),await fs.readFile(png));
  await assert.rejects(call('plan',p.id,{stage:'shots'}),/锁定/);await assert.rejects(call('fixContinuity',p.id),/锁定/);
  const after = await call('chat',p.id,{text:'重写分镜并补充资产'});
  assert.deepEqual(after.plan.shots,p.plan.shots);assert.equal(after.ratio,'9:16');assert.equal(after.plan.director.characters[0].look,'灰色手套');assert.equal(after.plan.director.characters[0].name,'小林');assert.equal(after.chat.at(-1).proposals[0].what,'clips');assert.match(after.chat.at(-1).text,/未执行改写/);assert.equal(modelCalls,1);
});
