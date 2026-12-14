import { useEffect, useRef, useState } from "react";
import type { OperationPayload, PrevisBatchStatus } from "@dx/contracts";
import { dx, send } from "../bridge";
import { useStore } from "../store";

type Props = {
  nodeId: string;
  projectId: string;
  branchId: string;
  shots: OperationPayload<"previs.batch-start">["shots"];
  tr(zh: string, en: string): string;
};
const labels = {
  running: ["导出中", "Rendering"],
  draining: ["正在完成当前镜头", "Finishing current shot"],
  paused: ["已暂停", "Paused"],
  ended: ["已结束", "Ended"],
  completed: ["已完成", "Completed"],
  succeeded: ["已生成", "Rendered"],
  cancelled: ["已取消", "Cancelled"],
  failed: ["失败", "Failed"],
  waiting: ["待处理", "Waiting"],
} as const;
export function ShotExportQueue({
  nodeId,
  projectId,
  branchId,
  shots,
  tr,
}: Props) {
  const [batch, setBatch] = useState<PrevisBatchStatus | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const lock = useRef(false),
    serial = useRef(0);
  useEffect(() => {
    let alive = true,
      timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = async () => {
      const seq = ++serial.current;
      try {
        const result = (await dx().core.read({
          kind: "previs.batch-status",
          nodeId,
          branchId,
        })) as { projectId: string; batch: PrevisBatchStatus | null };
        if (alive && seq === serial.current && result.projectId === projectId)
          setBatch(result.batch);
      } catch (e) {
        if (alive && seq === serial.current) setError(String(e));
      } finally {
        if (alive) timer = setTimeout(() => void refresh(), 650);
      }
    };
    void refresh();
    return () => {
      alive = false;
      serial.current++;
      clearTimeout(timer);
    };
  }, [projectId, branchId, nodeId]);
  const command = async (
    action?: "pause" | "resume" | "cancel-current" | "end",
  ) => {
    const view = useStore.getState().view;
    if (
      lock.current ||
      view?.projectId !== projectId ||
      view.branchId !== branchId
    )
      return;
    lock.current = true;
    setBusy(true);
    setError("");
    try {
      const current = (await dx().core.read({
        kind: "canvas.view",
      })) as typeof view;
      if (
        !current ||
        current.projectId !== projectId ||
        current.branchId !== branchId
      )
        return;
      const result =
        action && batch
          ? await send(current, "previs.batch-control", {
              nodeId,
              batchId: batch.id,
              action,
            })
          : await send(current, "previs.batch-start", { nodeId, shots });
      ++serial.current;
      setBatch(result.value as PrevisBatchStatus);
    } catch (e) {
      setError(String(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  const label = (key: keyof typeof labels) =>
    tr(labels[key][0], labels[key][1]);
  const live =
    batch &&
    (batch.activeJobId || !["completed", "ended"].includes(batch.mode));
  return (
    <section
      className="stage-shot-queue"
      aria-label={tr("本地逐镜队列", "Local shot queue")}
    >
      <nav>
        <button
          disabled={busy || !shots.length || !!live}
          onClick={() => void command()}
        >
          {tr(
            `导出所选 (${shots.length})`,
            `Export selected (${shots.length})`,
          )}
        </button>
        {batch?.mode === "running" && (
          <button disabled={busy} onClick={() => void command("pause")}>
            {tr("停止后续镜头", "Stop after current shot")}
          </button>
        )}
        {batch?.activeJobId && (
          <button
            disabled={busy}
            onClick={() => void command("cancel-current")}
          >
            {tr("取消当前并暂停", "Cancel current and pause")}
          </button>
        )}
        {batch &&
          !batch.activeJobId &&
          (batch.mode === "paused" || batch.mode === "ended") && (
            <button disabled={busy} onClick={() => void command("resume")}>
              {tr("继续未完成镜头", "Resume unfinished shots")}
            </button>
          )}
        {batch?.mode === "paused" && (
          <button disabled={busy} onClick={() => void command("end")}>
            {tr("结束此队列", "End this queue")}
          </button>
        )}
      </nav>
      {batch && (
        <>
          <p role="status">
            {label(batch.mode)} ·{" "}
            {batch.items.filter((i) => i.state === "succeeded").length}/
            {batch.items.length} · {Math.round(batch.progress * 100)}%
          </p>
          <progress value={batch.progress} max={1} />
          <details open={batch.mode === "paused"}>
            <summary>
              {tr("队列与冻结版本", "Queue and frozen revisions")}
            </summary>
            <small>
              {tr(
                "继续使用入队时的版本。相同版本已成功的镜头会复用原拍次。",
                "Resume uses the queued revision. Previously rendered shots at that revision reuse their take.",
              )}
            </small>
            {batch.items.map((item) => (
              <div key={JSON.stringify([item.sceneId, item.shotId])}>
                {item.name} · r{item.expectedSceneRevision} ·{" "}
                {label(item.state)}
                {item.error && <small> · {item.error}</small>}
              </div>
            ))}
          </details>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
