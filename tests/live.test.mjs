import test from 'node:test';
import assert from 'node:assert/strict';
import { partialString, planSoFar, lastThought, watchCall } from '../src/main/lab/live.mjs';
import { makeClient, createMessage, readSse } from '../src/main/llm.mjs';

test('partial JSON strings read as they stream in', () => {
  assert.equal(partialString('{"reply":"排好了 5', 'reply'), '排好了 5');
  assert.equal(partialString('{"reply":"a\\"b\\nc","x":1}', 'reply'), 'a"b\nc');
  assert.equal(partialString('{"reply":"\\u6392', 'reply'), '排');
  assert.equal(partialString('{"reply":"ab\\', 'reply'), 'ab');
  assert.equal(partialString('{"x":1}', 'reply'), null);
  assert.equal(partialString('"what":"a","what":"b c', 'what', { last: true }), 'b c');
});

test('plan progress: director line first, then the shot being written', () => {
  const d = planSoFar('{"director":{"title":"雨停之前","logline":"x","mood_curve":"安静 → 温','');
  assert.equal(d.at, 'director');
  assert.match(d.detail, /《雨停之前》.*安静 → 温/);
  const s = planSoFar('{"director":{"title":"T"},"shots":[{"n":1,"what":"开门","camera":"推"},{"n":2,"what":"磨豆子');
  assert.equal(s.at, 'shots');
  assert.equal(s.shots, 2);
  assert.match(s.detail, /第 2 镜：磨豆子/);
  assert.equal(lastThought('先看配方。 再想节奏，第二镜需要一个动作。'), '再想节奏，第二镜需要一个动作。');
});

test('a watched call reports progress, a heartbeat and a stall', async () => {
  const seen = [];
  const w = watchCall((e) => seen.push(e), { kind: 'agent', step: 'think' });
  w.onProgress({ type: 'thinking', delta: '想一想。' });
  await new Promise((r) => setTimeout(r, 320));
  w.onProgress({ type: 'text', delta: '{"reply":"好的，' });
  w.end();
  const last = seen.at(-1);
  assert.equal(last.done, true);
  assert.equal(last.text, '好的，');
  assert.equal(last.thinking, '想一想。');
  assert.ok(last.chars > 0);
  assert.equal(last.stalled, false);
});

const sse = (events) => new Response(new ReadableStream({
  start(c) {
    const enc = new TextEncoder();
    // split across chunk boundaries on purpose
    const text = events.map((e) => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join('');
    for (let i = 0; i < text.length; i += 7) c.enqueue(enc.encode(text.slice(i, i + 7)));
    c.close();
  },
}), { headers: { 'content-type': 'text/event-stream' } });

test('OpenAI-compatible streaming: thinking and text arrive as progress, the answer is only the text', async () => {
  let body;
  const fetchImpl = async (url, init) => {
    body = JSON.parse(init.body);
    return sse([{ choices: [{ delta: { reasoning_content: '先想。' } }] }, { choices: [{ delta: { content: '{"a":' } }] }, { choices: [{ delta: { content: '1}' }, finish_reason: 'stop' }], usage: { prompt_tokens: 3, completion_tokens: 2 } }, '[DONE]']);
  };
  const c = makeClient({ provider: 'openai', apiKey: 'k', baseURL: 'https://x/v1', fetchImpl });
  const got = [];
  const msg = await createMessage(c, { model: 'm', max_tokens: 100, system: 's', messages: [{ role: 'user', content: 'hi' }] }, { onProgress: (e) => got.push(e) });
  assert.equal(body.stream, true);
  assert.equal(msg.content[0].text, '{"a":1}');
  assert.deepEqual(got.map((e) => e.type), ['thinking', 'text', 'text']);
  assert.equal(msg.usage.output_tokens, 2);
});

test('a gateway that answers with plain JSON still works when streaming was asked for', async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }] }), { headers: { 'content-type': 'application/json' } });
  const c = makeClient({ provider: 'openai', apiKey: 'k', baseURL: 'https://x/v1', fetchImpl });
  const msg = await createMessage(c, { model: 'm', max_tokens: 10, messages: [{ role: 'user', content: 'hi' }] }, { onProgress: () => {} });
  assert.equal(msg.content[0].text, 'ok');
});

test('an error event inside the stream fails the call', async () => {
  const r = sse([{ error: { message: 'upstream died' } }]);
  await assert.rejects(readSse(r, () => {}), /upstream died/);
});
