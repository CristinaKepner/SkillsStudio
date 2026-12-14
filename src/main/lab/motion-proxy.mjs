// Codex speaks Responses. The Lab's existing gateways speak Messages or Chat Completions.
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const text = content => typeof content === 'string' ? content : (content || []).map(part => part.text || '').join('\n');
const commands = new Set(['exec_command', 'write_stdin', 'shell_command', 'apply_patch']);

function translate(body, anthropic) {
  const system = [body.instructions];
  const messages = [];
  const tools = [];
  for (const t of body.tools || []) {
    if (!commands.has(t.name)) continue;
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
      messages.push(anthropic ? { role: 'user', content: [{ type: 'tool_result', tool_use_id: item.call_id, content }] }
        : { role: 'tool', tool_call_id: item.call_id, content });
    }
  }
  const instructions = system.filter(Boolean).join('\n');
  const max_tokens = 32000;
  if (anthropic) return { model: body.model, messages, tools, system: instructions, max_tokens };
  return { model: body.model, messages: [{ role: 'system', content: instructions }, ...messages], tools, stream: false, max_tokens };
}

function reply(res, data, body, anthropic) {
  const message = data.choices?.[0]?.message;
  const blocks = anthropic ? data.content : [
    { type: 'text', text: message?.content },
    ...(message?.tool_calls || []).map(c => ({ type: 'tool_use', id: c.id, name: c.function.name, input: JSON.parse(c.function.arguments) })),
  ];
  const items = [];
  for (const block of blocks || []) {
    if (block.type === 'text' && block.text) items.push({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: block.text }] });
    if (block.type !== 'tool_use') continue;
    const tool = body.tools.find(t => t.name === block.name && commands.has(t.name));
    if (!tool) throw Error('Unexpected animation tool');
    const call = { name: block.name, call_id: block.id };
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

// A single turn gets a loopback capability, not the upstream provider key.
export async function withMotionProvider(config, run, signal) {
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
      const request = native ? body : translate(body, anthropic);
      while (!res.destroyed) {
        const upstream = await fetch(config.endpoint, {
          method: 'POST', redirect: 'error', signal: requestSignal,
          headers: { 'content-type': 'application/json', ...config.headers },
          body: JSON.stringify(request),
        });
        if (!upstream.ok) return res.writeHead(upstream.status).end(`Animation provider HTTP ${upstream.status}`);
        if (native) {
          res.writeHead(200, { 'content-type': 'text/event-stream' });
          await pipeline(Readable.fromWeb(upstream.body), res);
          return;
        }
        const data = await upstream.json();
        const truncated = anthropic ? data.stop_reason === 'max_tokens' : data.choices?.[0]?.finish_reason === 'length';
        if (!truncated) return reply(res, data, body, anthropic);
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
      res.end('Animation provider request failed. Check the API endpoint and protocol.');
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  try { return await run({ token, url: `http://127.0.0.1:${server.address().port}/v1` }); }
  finally { stop.abort(); server.close(); server.closeAllConnections(); }
}
