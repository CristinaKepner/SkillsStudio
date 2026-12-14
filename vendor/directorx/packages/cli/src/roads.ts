import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { newId, RoadDrawRequest } from "@dx/contracts";
import type { CoreClient } from "@dx/local-core";

export const roadHelp = `dx terrain road list [--project <dir>]
  List road presets and default widths in metres. 列出道路预设和默认宽度（米）。
dx terrain road scenes [--project <dir>]
  List scenes and their write scopes. 列出场次及其当前写入参数 scope。
dx terrain road draw --scope <json> --preset <id> --points '[[0,0,0],[10,0,0]]' [--width <m>] [--project <dir>]
dx terrain road draw --request <json> [--project <dir>]
  Copy one scope from scenes. Points are world XYZ in metres, Y up.
  复制 scenes 返回的一个 scope。控制点使用世界 XYZ 坐标，Y 轴向上，单位为米。
  JSON arguments also accept @file. A full request contains the scope fields, presetId, points,
  and optionally width, fitRoadbed, openWalls or roadOffset.
  JSON 参数可用 @文件。完整请求含 scope 的各字段、presetId、points，可选 width、fitRoadbed、openWalls、roadOffset。
  Retry the same request with its original commandId. For a new edit, read a fresh scope.
  重试时保留原请求及 commandId。新编辑请重新读取 scope。`;

interface SceneList {
  projectId: string;
  branchId: string;
  head: string;
  nodes: { nodeId: string; title: string; scenes: { sceneId: string; name: string; revision: number }[] }[];
}

function jsonArgument(value: string): unknown {
  return JSON.parse(value.startsWith("@") ? readFileSync(value.slice(1), "utf8") : value);
}

function objectArgument(value: string): Record<string, unknown> {
  const data = jsonArgument(value);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("Expected a JSON object / 需要 JSON 对象");
  return data as Record<string, unknown>;
}

type RoadCommand =
  | { action: "list" | "scenes"; project?: string }
  | { action: "draw"; project?: string; request: RoadDrawRequest };

export function parseRoadCommand([action, ...args]: string[]): RoadCommand {
  if (action === "list" || action === "scenes") {
    const { values } = parseArgs({ args, options: { project: { type: "string" } } });
    return { action, project: values.project };
  }
  if (action !== "draw") throw new Error(roadHelp);
  const { values } = parseArgs({ args, options: {
    project: { type: "string" }, scope: { type: "string" }, preset: { type: "string" },
    points: { type: "string" }, width: { type: "string" }, request: { type: "string" },
  } });
  const { project, scope, preset, points, width, request } = values;
  if (request !== undefined) {
    if ([scope, preset, points, width].some(value => value !== undefined)) throw new Error(roadHelp);
    return { action, project, request: RoadDrawRequest.parse(jsonArgument(request)) };
  }
  if (!scope || !preset || !points) throw new Error(roadHelp);
  const target = objectArgument(scope);
  return { action, project, request: RoadDrawRequest.parse({
    ...target, presetId: preset, points: jsonArgument(points), ...(width !== undefined && { width: Number(width) }),
  }) };
}

export async function runRoadCommand(client: CoreClient, command: RoadCommand): Promise<unknown> {
  if (command.action === "draw") return client.call("road.draw", command.request);
  if (command.action === "list") return client.call("road.presets");
  const { projectId, branchId, head, nodes } = await client.read<SceneList>({ kind: "previs.list" });
  return { projectId, branchId, head, scenes: nodes.flatMap(node => node.scenes.map(scene => ({
    name: scene.name, nodeTitle: node.title,
    scope: { projectId, branchId, expectedHead: head, nodeId: node.nodeId, sceneId: scene.sceneId, expectedSceneRevision: scene.revision, commandId: newId() },
  }))) };
}
