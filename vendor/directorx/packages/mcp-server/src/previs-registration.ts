import { z } from "zod";
import { toFailure } from "@dx/contracts";
import { describeFailure } from "./tools";

export const scope = {
  projectId: z.uuid(),
  branchId: z.uuid(),
  expectedHead: z.uuid(),
  commandId: z.uuid(),
  nodeId: z.uuid(),
  sceneId: z.string().min(1).max(128),
  expectedSceneRevision: z.int().min(0),
  taskId: z.string().min(1).max(128).optional(),
};
export const read = {
  readOnlyHint: true,
  destructiveHint: false,
  openWorldHint: false,
};
export const write = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
export const wrap = async (fn: () => unknown | Promise<unknown>) => {
  try {
    const data = await fn();
    return {
      content: [{ type: "text" as const, text: JSON.stringify(data) }],
      structuredContent: { data },
      ...((data as { ok?: boolean })?.ok === false ? { isError: true } : {}),
    };
  } catch (error) {
    return {
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(describeFailure(toFailure(error))),
        },
      ],
      isError: true,
    };
  }
};
