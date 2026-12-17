// Codex speaks Responses. The Lab's existing gateways speak Messages or Chat Completions.
import http from 'node:http';
import { readSse } from './llm.mjs';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const text = content => typeof content === 'string' ? content : (content || []).map(part => part.text || '').join('\n');
const commands = new Set(['exec_command', 'write_stdin', 'shell_command', 'apply_patch']);

function translate(body, anthropic, mcp = false) {
  const system = [body.instructions];
  const messages = [];
  const tools = [];
  for (const t of body.tools || []) {
    if (!mcp && !commands.has(t.name)) continue;
    const parameters = t.type === 'custom' ? { type: 'object', properties: { patch: { type: 'string' } }, required: ['patch'] } : t.parameters;
    tools.push(anthropic ? { name: t.name, description: t.description, input_schema: parameters }
      : { type: 'function', function: { name: t.name, description: t.description, parameters } });
  }
  for (const item of body.input) {
    if (item.type === 'message') {
      const content = text(item.content);
      if (['developer', 'system'].includes(item.role)) system.push(content);
      else if (content) messages.push({ role: item.role, content });
    } else if (item.type === 'function_call' || item.type === 'custom_tool_call') {
      const args = item.type === 'custom_tool_call' ? JSON.stringify({ patch: item.input }) : item.arguments;
      const call = { id: item.call_id, type: 'function', function: { name: item.name, arguments: args } };
      if (anthropic) messages.push({ role: 'assistant', content: [{ type: 'tool_use', id: item.call_id, name: item.name, input: JSON.parse(args) }] });
      else if (messages.at(-1)?.tool_calls) messages.at(-1).tool_calls.push(call);
      else messages.push({ role: 'assistant', content: null, tool_calls: [call] });
    } else if (item.type === 'function_call_output' || item.type === 'custom_tool_call_output') {
      const content = text(item.output);
      const images = Array.isArray(item.output) ? item.output.filter(p => p.type === 'input_image') : [];
      if (anthropic) {
        const blocks = images.map(p => {
          const [, media_type, data] = /^data:(image\/[^;]+);base64,(.+)$/.exec(p.image_url);
          return { type: 'image', source: { type: 'base64', media_type, data } };
        });
        messages.push({ role: 'user', content: [{ type: 'tool_result', tool_use_id: item.call_id,
          content: blocks.length ? [{ type: 'text', text: content }, ...blocks] : content }] });
      } else {
        messages.push({ role: 'tool', tool_call_id: item.call_id, content });
        if (images.length) messages.push({ role: 'user', content: images.map(p => ({ type: 'image_url', image_url: { url: p.image_url } })) });
      }
    }
  }
  const instructions = system.filter(Boolean).join('\n');
  const max_tokens = 32000;
  if (anthropic) return { model: body.model, messages, tools, system: instructions, max_tokens };
  return { model: body.model, messages: [{ role: 'system', content: instructions }, ...messages], tools, stream: false, max_tokens };
}

function reply(res, data, body, anthropic, mcp) {
  const message = data.choices?.[0]?.message;
  const blocks = anthropic ? data.content : [
    { type: 'text', text: message?.content },
    ...(message?.tool_calls || []).map(c => ({ type: 'tool_use', id: c.id, name: c.function.name, input: JSON.parse(c.function.arguments) })),
  ];
  const items = [];
  for (const block of blocks || []) {
    if (block.type === 'text' && block.text) items.push({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: block.text }] });
    if (block.type !== 'tool_use') continue;
    const tool = body.tools.find(t => t.name === block.name && (mcp || commands.has(t.name)));
    if (!tool) throw Error('Unexpected model tool');
    const call = { name: block.name, call_id: block.id };
    if (mcp) call.namespace = mcp;
    items.push(tool.type === 'custom' ? { ...call, type: 'custom_tool_call', input: block.input.patch }
      : { ...call, type: 'function_call', arguments: JSON.stringify(block.input) });
  }
  if (!items.length) throw Error('Empty model response');
  const id = `resp_${randomUUID()}`;
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const send = (type, fields) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...fields })}\n\n`);
  send('response.created', { response: { id } });
  for (const item of items) send('response.output_item.done', { item: { id: randomUUID(), ...item } });
  send('response.completed', { response: { id, status: 'completed' } });
  res.end();
}

// The CLI exposes MCP servers as namespaces. Flatten just the project's tools
// for gateways and restore their namespace on the way back to Codex.
const namespace = 'mcp__skillslab';
function projectRequest(body, protocol, director) {
  // Some models only receive Codex's tool_search declaration. Advertise
  // the same server registry directly, including for deferred MCP tools.
  body.tools = director.tools.map(({ name, description, inputSchema }) =>
    ({ type: 'function', name, description, parameters: inputSchema, strict: false }));
  // A turn can have several user messages. Keep all its tool receipts across
  // steers, but never replay earlier turns' screenshots or environment data.
  const start = body.input.findLastIndex(i => i.type === 'message' && i.role === 'user' &&
    text(i.content) === director.prompt);
  if (start < 0) throw Error('Missing Director prompt');
  // Do not replay environment metadata, past screenshots or stale tool results.
  const history = body.input.slice(0, start).filter(i => i.type === 'message' &&
    (i.role === 'assistant' || (i.role === 'user' && text(i.content).startsWith('## 项目现状'))))
    .slice(-12).map(i => {
      const raw = text(i.content);
      const content = i.role === 'user' ? raw.split('## 用户这一轮\n').at(-1).split('\n\n## set_shot.overlay')[0] : raw;
      return { type: 'message', role: i.role, content: content.slice(-4000) };
    });
  const current = body.input.slice(start).flatMap((item, index) => {
    if (index && item.type === 'message' && item.role === 'user' &&
        !text(item.content).startsWith('## 用户追加要求\n')) return [];
    if (item.type === 'function_call' && item.namespace === namespace) {
      const { namespace: ignored, ...call } = item;
      return [call];
    }
    if (item.type === 'function_call_output' || (item.type === 'message' && ['user','assistant'].includes(item.role))) return [item];
    return [];
  });
  const clean = { ...body, instructions: director.system, input: [...history, ...current], parallel_tool_calls: false };
  if (protocol === 'responses') return clean;
  return { ...translate(clean, protocol === 'messages', true), stream: true };
}

// Only the host can run stage operations, share approved frames or propose paid work.
// Drop the CLI's coding persona, environment metadata and tool declarations.
function directorRequest(body, protocol, { system, history, images, effort }) {
  const prompt = body.input.findLast(item => item.type === 'message' && item.role === 'user');
  const schema = body.text?.format?.schema;
  if (!prompt || !schema) throw Error('Missing Director prompt or schema');
  body.tools = [];
  if (protocol === 'responses') {
    const input = [...history, { role: 'user', content: prompt.content }];
    for (const { source } of images) input.at(-1).content.push({ type: 'input_image', image_url: imageURL(source) });
    return { ...body, instructions: system, tool_choice: 'none', input };
  }
  // These adapters do not all implement strict JSON schema output. The host
  // validates the complete response before applying any edit or tool request.
  const instructions = system + '\nReturn one JSON object matching this schema:\n' + JSON.stringify(schema);
  const anthropic = protocol === 'messages';
  const content = text(prompt.content);
  const messages = [...history, { role: 'user', content }];
  if (images.length) {
    messages.at(-1).content = [{ type: 'text', text: content }, ...images.map(image => anthropic ? image
      : { type: 'image_url', image_url: { url: imageURL(image.source) } })];
  }
  const request = { model: body.model, messages, stream: true, max_tokens: effort === 'high' ? 32000 : 8000 };
  if (anthropic) request.system = instructions;
  else messages.unshift({ role: 'system', content: instructions });
  return request;
}

const imageURL = source => `data:${source.media_type};base64,${source.data}`;

// Stream text to the UI, but apply decisions only after Codex reports completion.
async function streamDirector(upstream, res, body, protocol, onText, mcp, onActivity) {
  const native = protocol === 'responses';
  let answer = '', finish;
  const calls = new Map();
  if (native) res.writeHead(200, { 'content-type': 'text/event-stream' });
  await readSse(upstream, event => {
    // A complete plan can take longer than the stall threshold to stream.
    // Count tool argument chunks as progress without displaying raw JSON.
    if (event.type === 'response.function_call_arguments.delta' || event.delta?.partial_json ||
        event.choices?.[0]?.delta?.tool_calls?.length) onActivity?.();
    let delta;
    if (native) {
      if (mcp && event.item) {
        if (event.item.type === 'function_call') {
          if (!body.tools.some(t => t.name === event.item.name)) throw Error('Unexpected Director tool');
          event.item.namespace = namespace;
        } else if (!['message', 'reasoning'].includes(event.item.type)) throw Error('Unexpected Director output');
      }
      if (event.type === 'response.output_text.delta') delta = event.delta;
      res.write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    } else if (protocol === 'messages') {
      if (mcp && event.content_block?.type === 'tool_use') {
        const { id, name } = event.content_block;
        calls.set(event.index, { id, name, args: '' });
      }
      if (mcp && event.delta?.partial_json) calls.get(event.index).args += event.delta.partial_json;
      if (event.type === 'content_block_delta') delta = event.delta?.text;
      if (event.type === 'message_delta') finish = event.delta?.stop_reason;
    } else {
      const choice = event.choices?.[0];
      delta = choice?.delta?.content;
      if (mcp) for (const part of choice?.delta?.tool_calls || []) {
        const call = calls.get(part.index) || { id: part.id, name: '', args: '' };
        call.name += part.function?.name || '';
        call.args += part.function?.arguments || '';
        calls.set(part.index, call);
      }
      if (choice?.finish_reason) finish = choice.finish_reason;
    }
    if (typeof delta === 'string' && delta) {
      if (!native) answer += delta;
      onText(delta);
    }
  });
  if (native) return res.end();
  if (!['stop', 'end_turn', 'stop_sequence'].includes(finish) && !(calls.size && ['tool_use', 'tool_calls'].includes(finish))) return res.writeHead(422).end('Incomplete Director response.');
  const content = [{ type: 'text', text: answer }];
  for (const { id, name, args } of calls.values()) content.push({ type: 'tool_use', id, name, input: JSON.parse(args || '{}') });
  reply(res, { content }, body, true, mcp);
}

// A single turn gets a loopback capability, not the upstream provider key.
export async function withCodexProvider(config, run, signal, director) {
  const token = randomUUID();
  const stop = new AbortController();
  const requestSignal = signal ? AbortSignal.any([stop.signal, signal]) : stop.signal;
  let retriedTruncation = false;
  const server = http.createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/v1/responses' || req.headers.origin || req.headers.authorization !== `Bearer ${token}`) return res.writeHead(403).end();
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > 16 << 20) return res.writeHead(413).end();
        chunks.push(chunk);
      }
      const body = JSON.parse(Buffer.concat(chunks));
      body.model = config.model;
      const native = config.protocol === 'responses';
      const anthropic = config.protocol === 'messages';
      const mcp = director?.tools && namespace;
      const request = mcp ? projectRequest(body, config.protocol, director) : director ? directorRequest(body, config.protocol, director) : native ? body : translate(body, anthropic);
      while (!res.destroyed) {
        director?.onRequest?.();
        const upstream = await (director?.fetchImpl || fetch)(config.endpoint, {
          method: 'POST', redirect: 'error', signal: requestSignal,
          headers: { 'content-type': 'application/json', ...config.headers },
          body: JSON.stringify(request),
        });
        if (!upstream.ok) return res.writeHead(upstream.status).end(`${director ? 'Director' : 'Animation'} provider HTTP ${upstream.status}`);
        if (director && (native || upstream.headers.get('content-type')?.includes('text/event-stream'))) {
          return await streamDirector(upstream, res, body, config.protocol, director.onText, mcp, director.onActivity);
        }
        if (native) {
          res.writeHead(200, { 'content-type': 'text/event-stream' });
          await pipeline(Readable.fromWeb(upstream.body), res);
          return;
        }
        const data = await upstream.json();
        const truncated = anthropic ? data.stop_reason === 'max_tokens' : data.choices?.[0]?.finish_reason === 'length';
        if (!truncated) return reply(res, data, body, anthropic, mcp);
        if (director) return res.writeHead(422).end('Director response exceeded the output limit.');
        // Discard the entire partial reply. No command from it has reached Codex.
        if (retriedTruncation) {
          const used = anthropic ? data.usage?.output_tokens : data.usage?.completion_tokens;
          const detail = Number.isInteger(used) ? ` at ${used} output tokens` : '';
          return res.writeHead(422).end(`Animation provider truncated the response${detail}. Split the scene into smaller edits.`);
        }
        retriedTruncation = true;
        request.messages.push({ role: 'user', content: 'Your previous response was truncated. None of its commands ran. Keep earlier successful edits. Send just the next small edit in one tool call under 2000 characters, then wait for the result.' });
      }
    } catch {
      if (!res.headersSent) res.writeHead(502);
      res.end('Model provider request failed. Check the API endpoint and protocol.');
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  try { return await run({ token, url: `http://127.0.0.1:${server.address().port}/v1` }); }
  finally { stop.abort(); server.close(); server.closeAllConnections(); }
}
