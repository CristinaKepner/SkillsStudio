import test from 'node:test';
import assert from 'node:assert/strict';
import { agentTurn } from '../src/main/lab/agent.mjs';
import { createStageTurn } from '../src/main/lab/stage-agent.mjs';

const project = { id:'one',brief:'A performance', ratio:'16:9',duration:15,assets:{characters:{},settings:{},keyframes:{},clips:{}} };
const output = (stage, reply='') => ({stage, reply, ask:null, ledger:[], edits:[], proposals:[]});
const action = (action, name='', args='{}', offset=0) => ({action,name,args,offset});
const catalog = { skills:[] };
function model(responses) {
  const turns = [];
  const messages = {stream(body) {
    turns.push(structuredClone(body));
    const next = responses.shift();
    if (!next) throw Error('Unexpected model request');
    return {on(){},finalMessage: async()=>({content:[{type:'text',text:JSON.stringify(next)}]})};
  }};
  return { turns, client:{messages,beta:{messages},__sslabBase:'stage-tests'} };
}
const tools = [{name:'previs_list',description:'List scenes',inputSchema:{type:'object'}},
  {name:'previs_draw_road',title:'Draw a road',description:'Draw a road using the current scene revision',inputSchema:{type:'object',properties:{points:{type:'array'}}}}];

test('the normal director turn can discover, inspect and execute a project tool, then answer from its receipt', async()=>{
  const call = action('call','previs_draw_road','{"points":[[0,0],[2,3]]}');
  const {client,turns} = model([output(action('discover','road')),output(action('describe','previs_draw_road')),output(call),output(null,'Road added.')]);
  let lists=0;
  const calls=[], trace = [];
  const stage = {
    async listTools(){ lists++; return tools; },
    async callTool(name,args){calls.push({name,args}); return {structuredContent:{data:{revision:19,roadId:'road-fixture'}},content:[{type:'image',data:'example-binary'}]};},
  };
  const result=await agentTurn({client,stage,project,catalog,model:'claude-stage-test',message:'Add a road to the 3D stage',onStage:(...row)=>trace.push(row)});
  assert.equal(result.reply,'Road added.');
  assert.equal(result.usedStage,true);
  assert.equal(result.calls,4);
  assert.equal(lists,1);
  assert.deepEqual(calls,[{name:'previs_draw_road',args:{points:[[0,0],[2,3]]}}]);
  assert.match(turns[2].messages.at(-1).content,/properties/);
  assert.match(turns.at(-1).messages.at(-1).content,/road-fixture/);
  assert.doesNotMatch(turns.at(-1).messages.at(-1).content,/example-binary/);
  assert.deepEqual(trace.at(-1),[3,'previs_draw_road','done','call']);
});

test('an ordinary planning turn leaves the 3D service unopened',async()=>{
  const {client}=model([output(null,'Updated the plan.')]);
  const result=await agentTurn({client,project,catalog,model:'model',message:'Title ideas',stage:{listTools:()=>assert.fail('unexpected 3D startup')}});
  assert.equal(result.calls,1);
  assert.equal(result.usedStage,false);
});

test('the harness reads a large result in pages and rejects unregistered operations',async()=>{
  const run=createStageTurn({listTools:async()=>tools,callTool:async()=>({shots:['x'.repeat(25000),'tail'],id:'stage1'})});
  const first=await run(action('call','previs_list'));
  assert.ok(first.next>0);
  assert.deepEqual(first.keys,['shots','id']);
  assert.equal((await run(action('page','/shots/1'))).text,'"tail"');
  assert.equal((await run(action('page','', '{}',first.next))).next,null);
  await assert.rejects(run(action('call','run_shell')),/Unknown/);
  await assert.rejects(run(action('page','/__proto__')),/No such field/);
});

test('the director cancellation aborts an in-flight stage call and prevents any subsequent step',async()=>{
  const {client,turns}=model([output(action('call','previs_list')),output(action('call','previs_draw_road'))]);
  const controller=new AbortController();
  const stage={listTools:async()=>tools,callTool:async(_name,_args,{signal})=>{controller.abort();signal.throwIfAborted();}};
  await assert.rejects(agentTurn({client,project,catalog,stage,model:'model',message:'Stage',signal:controller.signal}),{name:'AbortError'});
  assert.equal(turns.length,1);
});

test('Lab chat IPC drives cloud asset tools through stdio and persists its trace and usage',async t=>{
  const { default:fs }=await import('node:fs');
  const { default:os }=await import('node:os');
  const { default:path }=await import('node:path');
  const { fileURLToPath }=await import('node:url');
  const { registerLab }=await import('../src/main/lab/ipc.mjs');
  const workspace=fs.mkdtempSync(path.join(os.tmpdir(),'lab-stage-chat-'));
  t.after(()=>fs.rmSync(workspace,{recursive:true,force:true}));
  // Only the fixture process reports whether environment names were inherited, never values.
  const envKey='DIRECTORX_OSS_TEST_INHERITANCE', before=process.env[envKey];
  process.env[envKey]='dummy-test-setting';
  t.after(()=>{ if (before===undefined) delete process.env[envKey]; else process.env[envKey]=before; });
  const {client,turns}=model([output(action('discover')),output(action('call','previs_cloud_assets')),
    output(action('call','previs_place_cloud_asset','{"id":"sample"}')),output(null,'Placed sample.')]);
  const handlers=new Map(), events=[], projects=[];
  const mcpPath=fileURLToPath(new URL('./fixtures/stage-mcp.mjs',import.meta.url));
  registerLab({
    handle:(name,cb)=>handlers.set(name,cb),
    settings:{get:key=>({workspace,model:'test-model'})[key]},
    resources:fileURLToPath(new URL('../resources',import.meta.url)),client:()=>client,emit:e=>events.push(e),
    async ensureDirectorX(id) {
      projects.push(id);
      return {projectDir:path.join(workspace,id,'stage.dxproj'),userData:workspace,runtimeDir:workspace,mcpPath};
    },
  });
  const created=handlers.get('lab:create')({brief:'Stage lighting'});
  const result=await handlers.get('lab:chat')(created.id,{text:'Place the sample in my 3D stage.'});
  assert.deepEqual(projects,[created.id]);
  assert.deepEqual([result.plan,result.usage.llmCalls],[null,4]);
  const observation=idx=>JSON.parse(turns[idx].messages.at(-1).content.split(' (data): ')[1]);
  assert.deepEqual(JSON.parse(observation(1).text).map(t=>t.name).sort(),['previs_cloud_assets','previs_place_cloud_asset']);
  const [receipt]=JSON.parse(observation(2).text);
  assert.equal(receipt.project,path.join(workspace,created.id,'stage.dxproj'));
  assert.match(receipt.turn,/^[0-9a-f-]{36}$/);
  assert.deepEqual(receipt.privateEnv,[]);
  assert.ok(receipt.pid!==process.pid);
  assert.equal(result.chat.at(-1).text,'Placed sample.');
  // The person sees 3D work in words, one row per kind; reading the tool list stays hidden.
  assert.deepEqual(result.chat.at(-1).trace.filter(r=>r.step.startsWith('3d:')).map(r=>[r.step.replace(/#\d+$/,''),r.status]),
    [['3d:找布景','done'],['3d:摆布景','done']]);
  assert.ok(!result.chat.at(-1).trace.some(r=>/previs_|discover/.test(r.step+r.detail)));
  // Placing something brings the stage forward so the person watches it happen.
  assert.deepEqual(events.filter(e=>e.type==='directorx:show'),[{type:'directorx:show',projectId:created.id}]);
});

test('preview and reference images use the host multimodal interface after consent', async()=>{
  const image={type:'image',mimeType:'image/png',data:'test-only-frame'};
  for (const allowed of [true,false]) {
    const {client,turns}=model([output(action('call','previs_list')),output(action('call','previs_list')),output(null,'Done')]);
    let confirmations=0;
    const stage={listTools:async()=>tools,callTool:async()=>({content:[image],structuredContent:{frame:1}})};
    const result=await agentTurn({client,project,catalog,stage,model:'model',message:'Review previews',
      confirmStageImages:async()=>{confirmations++;return allowed;}});
    assert.equal(result.calls,3);
    assert.equal(confirmations,1);
    const content=turns[1].messages.at(-1).content;
    if(allowed) {
      assert.equal(content[1].source.data,image.data);
      assert.equal(content[1].source.media_type,'image/png');
      assert.doesNotMatch(content[0].text,/test-only-frame/);
      assert.equal(typeof turns[2].messages.at(-3).content,'string');
    } else {
      assert.match(content,/imagesWithheld/);
      assert.doesNotMatch(content,/test-only-frame/);
    }
  }
});
