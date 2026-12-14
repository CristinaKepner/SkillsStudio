import { BaseEdge, getBezierPath, type EdgeProps } from "@xyflow/react";

/** Wires stay neutral; focus is communicated by opacity and width (the edge's class: rest or focus, app.css). */
export function TypedEdge({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition }: EdgeProps) {
  const [path] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition, curvature: 0.35 });
  return <BaseEdge id={id} path={path} interactionWidth={14} style={{ stroke: "var(--text-3)" }} />;
}
