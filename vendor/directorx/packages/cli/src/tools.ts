import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import type { Tool } from "@modelcontextprotocol/sdk/types.js";

export const toolsHelp = `dx tools list [--query timeline] [--project <dir>]
dx tools describe <tool> [--project <dir>]
dx tools call <tool> [--args <JSON | @file | ->] [--project <dir>]
Open the project in DirectorX or dx serve first. Run describe to see the live input schema.
先在导演台或 dx serve 打开工程，使用 describe 查看参数。用 - 从标准输入读取 JSON。`;

export async function runTools(
  argv: string[],
  serverFile: string,
): Promise<number> {
  if (!argv.length || argv.includes("--help")) {
    console.log(toolsHelp);
    return 0;
  }
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      project: { type: "string" },
      query: { type: "string" },
      args: { type: "string" },
    },
  });
  const [command, name] = positionals;
  if (
    command === "list"
      ? positionals.length !== 1
      : !["describe", "call"].includes(command ?? "") ||
        positionals.length !== 2
  )
    throw new Error(toolsHelp);
  if (
    (values.args !== undefined && command !== "call") ||
    (values.query !== undefined && command !== "list")
  )
    throw new Error(toolsHelp);

  const env: Record<string, string> = {};
  for (const key of [
    "DX_RUNTIME_DIR",
    "DX_SOCKET",
    "DX_TOKEN",
    "DX_CLIENT",
    "DX_TURN",
    "DX_PROJECT",
    "DX_PREVIS_FOCUS",
    "DX_PLAN",
    "ELECTRON_RUN_AS_NODE",
  ])
    if (process.env[key]) env[key] = process.env[key]!;
  const client = new Client({ name: "directorx-cli", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      serverFile,
      ...(values.project ? ["--project", resolve(values.project)] : []),
    ],
    env,
  });
  try {
    await client.connect(transport);
    if (command === "call") {
      const input = values.args ?? "{}";
      const json =
        input === "-"
          ? readFileSync(0, "utf8")
          : input.startsWith("@")
            ? readFileSync(input.slice(1), "utf8")
            : input;
      const parameters = JSON.parse(json);
      if (
        !parameters ||
        typeof parameters !== "object" ||
        Array.isArray(parameters)
      )
        throw new Error("Expected a JSON object.");
      const result = await client.callTool({
        name: name!,
        arguments: parameters,
      });
      const structured = result.structuredContent as
        | Record<string, unknown>
        | undefined;
      if (result.isError) {
        console.error(JSON.stringify(structured?.data ?? result.content));
        return 1;
      }
      const mixed =
        Array.isArray(result.content) &&
        result.content.some((block) => block.type !== "text");
      console.log(
        JSON.stringify(
          mixed
            ? { data: structured?.data, content: result.content }
            : (structured?.data ?? structured ?? result.content),
        ),
      );
      return 0;
    }
    const tools: Tool[] = [];
    let cursor: string | undefined;
    do {
      const page = await client.listTools({ cursor });
      tools.push(...page.tools);
      cursor = page.nextCursor;
    } while (cursor);
    if (command === "describe") {
      const tool = tools.find((tool) => tool.name === name);
      if (!tool) throw new Error(`Unknown MCP tool: ${name}`);
      console.log(JSON.stringify(tool, null, 2));
    } else {
      const terms = values.query?.trim().toLowerCase().split(/\s+/) ?? [];
      console.log(
        JSON.stringify(
          tools
            .filter((tool) =>
              terms.every((term) =>
                [tool.name, tool.title, tool.description]
                  .join(" ")
                  .toLowerCase()
                  .includes(term),
              ),
            )
            .map(({ name, title, annotations }) => ({
              name,
              title,
              readOnly: annotations?.readOnlyHint === true,
            })),
          null,
          2,
        ),
      );
    }
    return 0;
  } finally {
    await client.close();
    await transport.close();
  }
}
