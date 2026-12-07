import test from 'node:test';
import assert from 'node:assert/strict';
import { parseKeys, gatewayBase, probeKeys, planSetup } from '../src/main/onboard.mjs';

test('keys and addresses are tidied', () => {
  assert.deepEqual(parseKeys(' sk-api-aaaaaaaa\nsk-api-bbbbbbbb, sk-api-aaaaaaaa ; x'), ['sk-api-aaaaaaaa', 'sk-api-bbbbbbbb']);
  assert.equal(gatewayBase('gw.example.com'), 'https://gw.example.com/v1');
  assert.equal(gatewayBase('https://gw.example.com/v1/'), 'https://gw.example.com/v1');
  assert.equal(gatewayBase('https://gw.example.com/v1/chat/completions'), 'https://gw.example.com/v1');
  assert.equal(gatewayBase(''), '');
});

test('probing reports each key without exposing it, and the setup uses the best models reachable', async () => {
  const lists = {
    'sk-good-1111': ['gpt-6.1-sol', 'gemini-3.8-flash', 'doubao-seedance-2-5-260628', 'gpt-image-2.5-sunburst'],
    'sk-good-2222': ['claude-opus-5-5', 'text-embedding-3'],
  };
  const fetchImpl = async (url, init) => {
    const key = init.headers.Authorization.slice(7);
    if (!lists[key]) return new Response('{}', { status: 401 });
    return new Response(JSON.stringify({ data: lists[key].map((id) => ({ id })) }));
  };
  const keys = ['sk-good-1111', 'sk-bad-00000', 'sk-good-2222'];
  const res = await probeKeys({ base: 'https://gw/v1', keys, fetchImpl });
  assert.equal(res[1].ok, false);
  assert.match(res[1].error, /Key/);
  assert.ok(!JSON.stringify(res).includes('sk-'), 'results carry no key');
  const p = planSetup(res, keys, {});
  assert.equal(p.model, 'claude-opus-5-5');
  assert.equal(p.mainKey, 'sk-good-2222', 'the key that can reach the director model is the main key');
  assert.deepEqual(p.goodKeys, ['sk-good-1111', 'sk-good-2222']);
  assert.equal(p.videoModel, 'doubao-seedance-2-5-260628');
  assert.equal(p.imageModel, 'gpt-image-2.5-sunburst');
  assert.equal(p.listenModel, 'gemini-3.8-flash');
  assert.deepEqual(p.chat.slice(0, 2), ['claude-opus-5-5', 'gpt-6.1-sol']);
  assert.ok(!p.chat.includes('text-embedding-3'));
  assert.deepEqual(p.keys.map((k) => k.ok), [true, false, true]);
});

test('nothing reachable: not ok, and a missing capability is empty', async () => {
  const p = planSetup([{ i: 0, ok: true, models: ['gpt-6.1-sol'] }], ['k'], {});
  assert.equal(p.ok, true);
  assert.deepEqual(p.caps.video, []);
  assert.equal(planSetup([{ i: 0, ok: false, models: [], error: 'x' }], ['k'], {}).ok, false);
});
