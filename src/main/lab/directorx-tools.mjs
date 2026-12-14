// One stdio session per host director turn, pinned to its Lab project and DirectorX turn token.
import { randomUUID } from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const isStageTool = name => typeof name === 'string' && name.startsWith('previs_');

export function createStageTools(ensureDirectorX, projectId, { signal, turnId = randomUUID() } = {}) {
  let connection, client, transport, closed = false;
  async function connect() {
    signal?.throwIfAborted();
    if (closed) throw Error('The 3D director turn has ended');
    if (!connection) connection = (async () => {
      const { projectDir, runtimeDir, userData, mcpPath } = await ensureDirectorX(projectId);
      signal?.throwIfAborted();
      if (closed) throw Error('The 3D director turn has ended');
      client = new Client({ name: 'skillsstudio-lab-director', version: '1' });
      transport = new StdioClientTransport({
        command: process.execPath,
        args: [mcpPath, '--studio-project', projectDir, '--turn', turnId],
        env: { ELECTRON_RUN_AS_NODE:'1', DX_RUNTIME_DIR:runtimeDir, DX_USER_DATA:userData },
        stderr: 'pipe',
      });
      let diagnostic = '';
      transport.stderr?.on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-1000); });
      try {
        await client.connect(transport, { signal, timeout:30000 });
      } catch (error) {
        // Never send process diagnostics containing tokens, project paths or the local
        // environment to a model. Human-readable, expected startup failures are handled by the host.
        if (diagnostic) console.warn('DirectorX MCP failed to initialize its project-scoped turn.');
        throw error;
      }
      return client;
    })();
    return connection;
  }
  return {
    async listTools() {
      const session = await connect(), tools = [];
      let cursor;
      do {
        const page = await session.listTools({cursor}, {signal});
        tools.push(...page.tools.filter(tool => isStageTool(tool.name)));
        cursor = page.nextCursor;
      } while (cursor);
      return tools;
    },
    async callTool(name, args) {
      if (!isStageTool(name)) throw Error('Only 3D director tools are available in this turn');
      const session = await connect();
      return session.callTool({name, arguments:args}, undefined, {signal, timeout:120000});
    },
    async close() {
      closed = true;
      if (client) await client.close();
    },
  };
}
