import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  newPrevisId,
  type ProductionCard,
  type SceneDocument,
  type StageDocument,
} from "@dx/previs";
import type { NodeView } from "@dx/contracts";
import { assetUrl, dx, send } from "../bridge";
import { useStore } from "../store";
import { ShotExportQueue } from "./ShotExportQueue";
import { ShootingSources } from "./ShootingSources";
import { TakeShelf } from "./TakeShelf";
import "./production-library.css";

type Tr = (zh: string, en: string) => string;
export interface TakeLocation {
  sceneId: string;
  timeUs: number;
  cameraId?: string;
  shotId?: string;
  objectId?: string;
  regionId?: string;
}
interface Props {
  stage: StageDocument;
  scene: SceneDocument;
  tr: Tr;
  images: NodeView[];
  jump(location: TakeLocation): void;
  save(card: ProductionCard): Promise<boolean>;
  remove(id: string): Promise<boolean>;
  setReferenceHost(element: HTMLDivElement | null): void;
  queueScope: { projectId: string; branchId: string; nodeId: string };
}
const kinds = {
  world: ["世界设定", "World"],
  character: ["人物", "Character"],
  place: ["地点", "Location"],
  shot: ["镜头", "Shot"],
  reference: ["参考", "Reference"],
  task: ["待办", "Task"],
} as const;
const emptyCard = (): ProductionCard => ({ id: newPrevisId(), kind: "world", title: "", notes: "" });
export function ProductionLibrary({ stage, scene, tr, images, jump, save, remove, setReferenceHost, queueScope }: Props) {
  const tabs = [
    ["reference", tr("参考视频3D重建", "3D from reference video")],
    ["takes", tr("拍次", "Takes")],
    ["sources", tr("拍摄源", "Sources")],
    ["shots", tr("逐镜出片", "Shot exports")],
    ["cards", tr("制作档案", "Production cards")],
  ] as const;
  const [tab, setTab] = useState<(typeof tabs)[number][0]>("reference");
  const tabGroup = useId();
  const [query, setQuery] = useState(""),
    [sceneId, setSceneId] = useState("");
  const [draft, setDraft] = useState<ProductionCard | null>(null),
    [busy, setBusy] = useState(false);
  const [selection, setSelection] = useState<string[]>([]),
    [status, setStatus] = useState("");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const cards = scene.planning.cards ?? [];
  const scenes = stage.scenes.filter((s) => !sceneId || s.sceneId === sceneId);
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const matches = (...words: string[]) => {
    const all = words.join(" ").toLocaleLowerCase();
    return terms.every((t) => all.includes(t));
  };
  const shots = scenes
    .flatMap((s) => s.shots.map((h) => ({ s, h, key: JSON.stringify([s.sceneId, h.id]) })))
    .filter(({ s, h }) => matches(s.name, h.name, s.cameras.find((c) => c.id === h.cameraId)?.name ?? ""));
  const choices = useMemo(
    () =>
      Array.from(
        new Map(
          images
            .filter((n) => n.output?.mediaType === "image")
            .map((n) => [n.output!.assetHash, n.title ?? n.output!.assetHash.slice(7, 19)]),
        ).entries(),
      ),
    [images],
  );
  const patch = (value: Partial<ProductionCard>) => setDraft((d) => (d ? { ...d, ...value } : d));
  const importReference = async () => {
    const source = useStore.getState().view;
    if (!source || !draft || busy) return;
    setBusy(true);
    try {
      const [grant] = await dx().files.pick("image");
      const current = useStore.getState().view;
      if (
        !grant ||
        !mounted.current ||
        current?.projectId !== source.projectId ||
        current.branchId !== source.branchId
      )
        return;
      const { value } = await send(current, "asset.import", { fileGrantId: grant.grantId });
      const asset = value as { mediaType: string; assetHash: string };
      if (asset.mediaType !== "image") throw new Error(tr("请选择一张图片。", "Choose an image."));
      if (mounted.current)
        setDraft((card) => (card?.id === draft.id ? { ...card, referenceHash: asset.assetHash } : card));
    } catch (error) {
      if (mounted.current) setStatus(String(error));
    } finally {
      if (mounted.current) setBusy(false);
    }
  };
  const commit = async () => {
    if (!draft?.title.trim() || busy) return;
    const changed = { ...draft, title: draft.title.trim() };
    setBusy(true);
    try {
      if (await save(changed)) setDraft(null);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="stage-production" data-testid="stage-production">
      <nav role="tablist" aria-label={tr("拍摄资料", "Production")}>
        {tabs.map(([id, label], index) => (
          <button key={id} type="button" role="tab" id={tabGroup + id}
            aria-selected={tab === id} aria-controls={tabGroup + "panel"}
            tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}
            onKeyDown={(event) => {
              const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length,
                Home: 0, End: tabs.length - 1 }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              event.stopPropagation();
              const nextId = tabs[next]![0];
              setTab(nextId);
              document.getElementById(tabGroup + nextId)?.focus();
            }}>
            {label}
          </button>
        ))}
      </nav>
      <div className="stage-production-content" role="tabpanel" id={tabGroup + "panel"} aria-labelledby={tabGroup + tab}>
      {tab === "reference" && <div ref={setReferenceHost} />}
      {tab !== "reference" && tab !== "cards" && (
        <select
          aria-label={tr("场次筛选", "Scene filter")}
          value={sceneId}
          onChange={(e) => setSceneId(e.target.value)}
        >
          <option value="">{tr("全部场次", "All scenes")}</option>
          {stage.scenes.map((s) => (
            <option key={s.sceneId} value={s.sceneId}>
              {s.name}
            </option>
          ))}
        </select>
      )}
      {tab !== "reference" && <input
        type="search"
        aria-label={tr("搜索素材和资料", "Search media and records")}
        placeholder={tr("搜索场次、镜头、人物或事件", "Search scenes, shots, cast or events")}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />}
      {tab === "takes" && (
        <TakeShelf
          scenes={scenes}
          allScenes={stage.scenes}
          query={query}
          tr={tr}
          jump={jump}
          report={setStatus}
        />
      )}
      {tab === "sources" && <ShootingSources scenes={scenes} query={query} tr={tr} jump={jump} />}
      {tab === "shots" && (
        <>
          <ShotExportQueue key={JSON.stringify(queueScope)} {...queueScope} tr={tr} shots={stage.scenes.flatMap(s => s.shots
            .filter(h => selection.includes(JSON.stringify([s.sceneId,h.id])))
            .map(h => ({sceneId:s.sceneId,shotId:h.id,expectedSceneRevision:s.revision})))} />
          {shots.map(({ s, h, key }) => (
            <label key={key}>
              <input
                type="checkbox"
                disabled={busy}
                checked={selection.includes(key)}
                onChange={(e) =>
                  setSelection((v) => (e.target.checked ? [...v, key] : v.filter((k) => k !== key)))
                }
              />
              {s.name} · {h.name}{" "}
              <small>
                {(h.inUs / 1e6).toFixed(2)}–{(h.outUs / 1e6).toFixed(2)} s
              </small>
            </label>
          ))}
        </>
      )}
      {tab === "cards" && (
        <>
          <small>{scene.name}</small>
          <button disabled={busy} onClick={() => setDraft(emptyCard())}>
            {tr("新建制作卡", "New production card")}
          </button>
          {!draft &&
            cards
              .filter((c) => matches(c.title, c.notes, tr(kinds[c.kind][0], kinds[c.kind][1])))
              .map((c) => (
                <article key={c.id}>
                  <button onClick={() => setDraft({ ...c })}>
                    {c.done ? "✓ " : ""}
                    {c.title}
                  </button>
                  <small>{tr(kinds[c.kind][0], kinds[c.kind][1])}</small>
                  {c.notes && <p>{c.notes}</p>}
                  {c.referenceHash && <img loading="lazy" src={assetUrl(c.referenceHash)} alt={c.title} />}
                  {c.relatedIds?.map((id) => {
                    const related = cards.find((x) => x.id === id);
                    return (
                      related && (
                        <button key={id} onClick={() => setDraft({ ...related })}>
                          {related.title}
                        </button>
                      )
                    );
                  })}
                  {c.objectId && scene.objects.some((o) => o.id === c.objectId) && (
                    <button onClick={() => jump({ sceneId: scene.sceneId, timeUs: 0, objectId: c.objectId })}>
                      {tr("定位角色", "Locate actor")}
                    </button>
                  )}
                  {c.regionId && scene.regions.some((r) => r.id === c.regionId) && (
                    <button onClick={() => jump({ sceneId: scene.sceneId, timeUs: 0, regionId: c.regionId })}>
                      {tr("进入地点", "Enter location")}
                    </button>
                  )}
                  {c.shotId && scene.shots.some((s) => s.id === c.shotId) && (
                    <button
                      onClick={() => {
                        const s = scene.shots.find((s) => s.id === c.shotId)!;
                        jump({ sceneId: scene.sceneId, timeUs: s.inUs, shotId: s.id, cameraId: s.cameraId });
                      }}
                    >
                      {tr("查看镜头", "Open shot")}
                    </button>
                  )}
                </article>
              ))}
          {draft && (
            <fieldset>
              <select
                aria-label={tr("资料类型", "Card type")}
                value={draft.kind}
                onChange={(e) => patch({ kind: e.target.value as ProductionCard["kind"] })}
              >
                {Object.entries(kinds).map(([key, name]) => (
                  <option key={key} value={key}>
                    {tr(name[0], name[1])}
                  </option>
                ))}
              </select>
              <input
                aria-label={tr("标题", "Title")}
                placeholder={tr("标题", "Title")}
                maxLength={256}
                value={draft.title}
                onChange={(e) => patch({ title: e.target.value })}
              />
              <textarea
                aria-label={tr("制作笔记", "Production notes")}
                placeholder={tr("制作笔记", "Production notes")}
                maxLength={8000}
                value={draft.notes}
                onChange={(e) => patch({ notes: e.target.value })}
              />
              {(["objectId", "regionId", "shotId", "referenceHash"] as const).map((key, i) => {
                const title = [
                  tr("关联角色", "Link actor"),
                  tr("关联地点", "Link location"),
                  tr("关联镜头", "Link shot"),
                  tr("画布参考图", "Canvas reference image"),
                ][i];
                const values: [string, string][] =
                  key === "referenceHash"
                    ? choices
                    : (key === "shotId"
                        ? scene.shots
                        : key === "regionId"
                          ? scene.regions
                          : scene.objects.filter((o) => o.kind === "character")
                      ).map((o) => [o.id, o.name]);
                return (
                  <label key={key}>
                    {title}
                    <select
                      value={draft[key] ?? ""}
                      onChange={(e) => patch({ [key]: e.target.value || undefined })}
                    >
                      <option value="">—</option>
                      {draft[key] && !values.some(([id]) => id === draft[key]) && (
                        <option value={draft[key]}>
                          {key === "referenceHash"
                            ? tr("当前参考图", "Current reference image")
                            : tr("已归档的引用", "Archived reference")}
                        </option>
                      )}
                      {values.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
              <button disabled={busy} type="button" onClick={() => void importReference()}>
                {tr("从文件导入参考图", "Import reference image")}
              </button>
              {draft.referenceHash && (
                <img src={assetUrl(draft.referenceHash)} alt={tr("参考图预览", "Reference image preview")} />
              )}
              {cards.length > 0 && (
                <details>
                  <summary>{tr("关联制作卡", "Related cards")}</summary>
                  {cards
                    .filter((c) => c.id !== draft.id)
                    .map((c) => (
                      <label key={c.id}>
                        <input
                          type="checkbox"
                          checked={draft.relatedIds?.includes(c.id) ?? false}
                          onChange={(e) =>
                            patch({
                              relatedIds: e.target.checked
                                ? [...(draft.relatedIds ?? []), c.id]
                                : (draft.relatedIds ?? []).filter((id) => id !== c.id),
                            })
                          }
                        />
                        {c.title}
                      </label>
                    ))}
                </details>
              )}
              {draft.kind === "task" && (
                <label>
                  <input
                    type="checkbox"
                    checked={!!draft.done}
                    onChange={(e) => patch({ done: e.target.checked })}
                  />
                  {tr("已完成", "Completed")}
                </label>
              )}
              <nav>
                <button disabled={busy || !draft.title.trim()} onClick={() => void commit()}>
                  {tr("保存资料", "Save card")}
                </button>
                <button disabled={busy} onClick={() => setDraft(null)}>
                  {tr("取消", "Cancel")}
                </button>
                {cards.some((c) => c.id === draft.id) && (
                  <button
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        if (await remove(draft.id)) setDraft(null);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {tr("删除资料卡", "Delete card")}
                  </button>
                )}
              </nav>
            </fieldset>
          )}
        </>
      )}
      {tab !== "reference" && status && <p role="status">{status}</p>}
      </div>
    </section>
  );
}
