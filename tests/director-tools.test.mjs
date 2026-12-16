import test from 'node:test';
import assert from 'node:assert/strict';
import { handleRpc } from '../src/main/agent-bridge.mjs';
import { directorTools } from '../src/main/lab/director-tools.mjs';

test('Director exposes only project tools and stages edits and paid proposals', async () => {
  const project = { id: 'bound', brief: 'Moonrise', assets: {} };
  const session = directorTools({ project, digest: p => p.brief, canSearch: true, catalog: { skills: [] } });
  const call = (name, args = {}) => handleRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, session);
  for (const name of ['lab_list', 'lab_create', 'lab_generate', 'lab_write_plan', 'stage']) assert.ok((await call(name)).error);
  assert.ok((await call('lab_open', { id: 'other' })).result.isError);
  assert.match((await call('lab_open')).result.content[0].text, /Moonrise/);
  assert.ok((await call('lab_set_brief', { duration: -1 })).result.isError);
  await call('lab_set_brief', { brief: 'Sunrise' });
  assert.equal(project.brief, 'Moonrise');
  assert.equal(session.turn.edits.length, 1);
  assert.ok((await call('search', { queries: ['sun'] })).result.isError);
  const proposal = { what: 'clips', shots: [1], label: '生成第一镜' };
  await call('proposals', proposal);
  assert.deepEqual(session.turn.proposals, [proposal]);
});
