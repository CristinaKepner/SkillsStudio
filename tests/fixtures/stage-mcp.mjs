// Real SDK transport for exercising the host harness without Electron or a model account.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({name:'stage-test', version:'1.0.0'});
const read = (key) => process.argv[process.argv.indexOf(key) + 1];
const respond = (value) => ({content:[{type:'text',text:JSON.stringify(value)}]});
server.registerTool('previs_cloud_assets', {inputSchema:{}}, () => respond({
  project:read('--studio-project'), turn:read('--turn'), pid:process.pid,
  privateEnv:Object.keys(process.env).filter(key => key.startsWith('DIRECTORX_OSS') || key === 'ANTHROPIC_API_KEY'),
}));
server.registerTool('previs_place_cloud_asset', {inputSchema:{id:z.string()}}, ({id}) => respond({placed:id}));
server.registerTool('request_run', {inputSchema:{}}, () => respond({unexpected:true}));
await server.connect(new StdioServerTransport());
