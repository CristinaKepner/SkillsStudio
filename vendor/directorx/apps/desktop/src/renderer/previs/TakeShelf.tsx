import { useState } from "react";
import type { ExportRecord, SceneDocument } from "@dx/previs";
import { assetUrl, dx } from "../bridge";
import type { TakeLocation } from "./ProductionLibrary";

type Tr = (zh: string, en: string) => string;
type Entry = { scene: SceneDocument; job: ExportRecord };
const tags: Record<string, [string, string]> = {
  close: ["近景", "Close"],
  medium: ["中景", "Medium"],
  wide: ["全景", "Wide"],
  fixed: ["固定", "Fixed"],
  dolly: ["推拉", "Dolly"],
  truck: ["横移", "Truck"],
  orbit: ["环绕", "Orbit"],
  keyframes: ["关键帧", "Keyframes"],
};
function TakeMedia({ job, name }: { job: ExportRecord; name: string }) {
  const src = assetUrl(job.assetHash!);
  if (job.kind === "preview") return <img src={src} alt={name} />;
  if (job.format === "audio") return <audio controls src={src} />;
  return <video controls preload="metadata" src={src} />;
}

export function TakeShelf({
  scenes,
  allScenes,
  query,
  tr,
  jump,
  report,
}: {
  scenes: SceneDocument[];
  allScenes: SceneDocument[];
  query: string;
  tr: Tr;
  jump(location: TakeLocation): void;
  report(message: string): void;
}) {
  const [facet, setFacet] = useState({ cast: "", framing: "", movements: "", events: "" });
  const [group, setGroup] = useState<"none" | "scene" | "cast" | "events">("none"),
    [sort, setSort] = useState("newest");
  const [grid, setGrid] = useState(false),
    [after, setAfter] = useState(""),
    [before, setBefore] = useState("");
  const [preview, setPreview] = useState(""),
    [compare, setCompare] = useState<string[]>([]);
  const entries = (list: SceneDocument[]) =>
    list.flatMap((scene) =>
      scene.exports
        .filter((job) => job.state === "succeeded" && !!job.assetHash)
        .map((job) => ({ scene, job })),
    );
  const all = entries(scenes);
  const translation = (s: string) => (tags[s] ? tr(...tags[s]) : s);
  const terms = query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  const name = ({ scene, job }: Entry) =>
    job.slate?.shotNames.join(" / ") || job.slate?.sceneName || scene.name;
  const time = ({ scene, job }: Entry) =>
    job.slate?.timeUs ??
    Math.round(((job.range?.startFrame ?? 0) * 1e6) / (job.fps ?? scene.exportSettings.fps));
  const fields = ["cast", "framing", "movements", "events"] as const;
  const filtered = all
    .filter((entry) => {
      const slate = entry.job.slate;
      if (fields.some((k) => facet[k] && !slate?.[k].includes(facet[k]))) return false;
      const start = time(entry) / 1e6;
      if ((after !== "" && start < Number(after)) || (before !== "" && start > Number(before))) return false;
      const words = [
        entry.scene.name,
        name(entry),
        ...fields.flatMap((k) => (slate?.[k] ?? []).flatMap((v) => [v, translation(v)])),
      ]
        .join(" ")
        .toLocaleLowerCase();
      return terms.every((t) => words.includes(t));
    })
    .sort((a, b) => {
      if (sort === "story") return time(a) - time(b);
      const delta = (a.job.createdAt ?? "").localeCompare(b.job.createdAt ?? "");
      return sort === "oldest" ? delta : -delta;
    });
  const groups = new Map<string, Entry[]>();
  for (const entry of filtered) {
    const values =
      group === "none" ? [""] : group === "scene" ? [entry.scene.name] : (entry.job.slate?.[group] ?? []);
    for (const key of values.length ? values : [tr("未标注", "Unmarked")]) {
      const previous = groups.get(key);
      if (previous) previous.push(entry);
      else groups.set(key, [entry]);
    }
  }
  const compared = entries(allScenes).filter((entry) => compare.includes(entry.job.jobId));
  return (
    <>
      <details>
        <summary>{tr("筛选与排列", "Filter and arrange")}</summary>
        {fields.map((key, i) => (
          <label key={key}>
            {[tr("人物", "Cast"), tr("景别", "Framing"), tr("运镜", "Movement"), tr("事件", "Event")][i]}
            <select value={facet[key]} onChange={(e) => setFacet({ ...facet, [key]: e.target.value })}>
              <option value="">{tr("全部", "All")}</option>
              {[...new Set(all.flatMap(({ job }) => job.slate?.[key] ?? []))].sort().map((v) => (
                <option key={v} value={v}>
                  {key === "cast" || key === "events" ? v : translation(v)}
                </option>
              ))}
            </select>
          </label>
        ))}
        <div className="stage-production-compare">
          <label>
            {tr("起拍不早于 (s)", "Starts after (s)")}
            <input
              type="number"
              min="0"
              step="any"
              value={after}
              onChange={(e) => setAfter(e.target.value)}
            />
          </label>
          <label>
            {tr("起拍不晚于 (s)", "Starts before (s)")}
            <input
              type="number"
              min="0"
              step="any"
              value={before}
              onChange={(e) => setBefore(e.target.value)}
            />
          </label>
        </div>
        <label>
          {tr("分组", "Group by")}
          <select value={group} onChange={(e) => setGroup(e.target.value as typeof group)}>
            <option value="none">—</option>
            <option value="scene">{tr("场次", "Scene")}</option>
            <option value="cast">{tr("人物", "Cast")}</option>
            <option value="events">{tr("事件", "Event")}</option>
          </select>
        </label>
        <label>
          {tr("排序", "Order")}
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">{tr("最新拍摄", "Newest first")}</option>
            <option value="oldest">{tr("最早拍摄", "Oldest first")}</option>
            <option value="story">{tr("场次时间", "Story time")}</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={grid} onChange={(e) => setGrid(e.target.checked)} />
          {tr("网格视图", "Grid view")}
        </label>
      </details>
      {compared.length > 0 && (
        <div className="stage-production-compare">
          {compared.map((entry) => (
            <figure key={entry.job.jobId}>
              <figcaption>
                {name(entry)} · r{entry.job.revision}
              </figcaption>
              <TakeMedia job={entry.job} name={name(entry)} />
              <button onClick={() => setCompare((ids) => ids.filter((id) => id !== entry.job.jobId))}>
                {tr("移出对照", "Remove from comparison")}
              </button>
            </figure>
          ))}
        </div>
      )}
      {!all.length ? (
        <p>{tr("截帧或导出后，拍次会显示在这里。", "Sample a frame or export to add a take.")}</p>
      ) : (
        !filtered.length && <p>{tr("没有符合筛选条件的拍次。", "No takes match the filters.")}</p>
      )}
      {Array.from(groups, ([key, items]) => (
        <section key={key}>
          {key && <h4>{key}</h4>}
          <div className={grid ? "stage-takes-grid" : "stage-takes-list"}>
            {items.map((entry) => {
              const { scene, job } = entry,
                slate = job.slate;
              const labels = [...(slate?.framing ?? []), ...(slate?.movements ?? [])].map(translation);
              return (
                <article key={job.jobId}>
                  <strong>{name(entry)}</strong>
                  <small>
                    {scene.name} · r{job.revision} · {(time(entry) / 1e6).toFixed(2)} s ·{" "}
                    {job.kind === "preview" ? "PNG" : job.format === "audio" ? "WAV" : "MP4"}{" "}
                    {labels.join(" · ")}
                  </small>
                  {slate?.cast.length ? <small>{slate.cast.join(" · ")}</small> : null}
                  <nav>
                    <button onClick={() => setPreview(preview === job.jobId ? "" : job.jobId)}>
                      {tr("预览", "Preview")}
                    </button>
                    <button
                      disabled={compare.includes(job.jobId) || compare.length === 2}
                      onClick={() => setCompare((ids) => [...ids, job.jobId])}
                    >
                      {tr("加入对照", "Compare")}
                    </button>
                    <button
                      onClick={() =>
                        jump({
                          sceneId: scene.sceneId,
                          timeUs: time(entry),
                          shotId: slate?.shotId,
                          cameraId: slate?.cameraId,
                        })
                      }
                    >
                      {tr("定位到 3D", "Locate in 3D")}
                    </button>
                    <button
                      onClick={() =>
                        void dx()
                          .assets.reveal(job.assetHash!)
                          .catch((e) => report(String(e)))
                      }
                    >
                      {tr("显示文件", "Show file")}
                    </button>
                  </nav>
                  {preview === job.jobId && <TakeMedia job={job} name={name(entry)} />}
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}
