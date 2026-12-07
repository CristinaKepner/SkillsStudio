import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, RefreshCw, Search } from "lucide-react";
import { dx } from "../bridge";

export const libraryPageSize = 24;
type Tr = (zh: string, en: string) => string;
type Group = "objects" | "scenes";

type ToolbarProps = {
  group: Group;
  tr: Tr;
  query: string;
  onQuery(value: string): void;
  kind: string;
  kinds: ReadonlyArray<readonly [string, string]>;
  onKind(value: string): void;
  page: number;
  total?: number;
  onPage(value: number): void;
  onRefresh(): void;
  disabled: boolean;
};

export function LibraryToolbar({ group, tr, query, onQuery, kind, kinds, onKind, page, total, onPage, onRefresh, disabled }: ToolbarProps) {
  const objects = group === "objects";
  const searchLabel = objects ? tr("搜索对象", "Search objects") : tr("搜索场景", "Search scenes");
  const refreshLabel = objects ? tr("刷新对象", "Refresh objects") : tr("刷新场景", "Refresh scenes");
  return <>
    <div className="stage-library-search-row">
      <label className="stage-library-search"><Search size={14} aria-hidden="true" />
        <input type="search" aria-label={searchLabel} placeholder={searchLabel} maxLength={256}
          value={query} onChange={event => onQuery(event.target.value)} disabled={disabled} />
      </label>
      <button type="button" className="ib" aria-label={refreshLabel} title={refreshLabel}
        disabled={disabled} onClick={onRefresh}><RefreshCw size={14} /></button>
    </div>
    <div className="stage-library-filters">
      <select aria-label={objects ? tr("对象分类", "Object category") : tr("场景分类", "Scene category")}
        value={kind} onChange={event => onKind(event.target.value)} disabled={disabled}>
        <option value="">{tr("全部分类", "All categories")}</option>
        {kinds.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      {total !== undefined && total > 0 && <div className="stage-library-pagination">
        {total > libraryPageSize && <button type="button" className="ib" disabled={disabled || page === 0}
          aria-label={tr("上一页", "Previous page")} onClick={() => onPage(page - 1)}><ChevronLeft size={14} /></button>}
        <span>{total > libraryPageSize
          ? `${page * libraryPageSize + 1}–${Math.min((page + 1) * libraryPageSize, total)} / ${total}`
          : tr(`${total} 项`, `${total} ${total === 1 ? "item" : "items"}`)}</span>
        {total > libraryPageSize && <button type="button" className="ib" disabled={disabled || (page + 1) * libraryPageSize >= total}
          aria-label={tr("下一页", "Next page")} onClick={() => onPage(page + 1)}><ChevronRight size={14} /></button>}
      </div>}
    </div>
  </>;
}

type CardProps = {
  group: Group; id: string; name: string; caption: string; note?: string; action: string;
  tr: Tr; onAdd(): void; disabled: boolean;
};

export function LibraryCard({ group, id, name, caption, note, action, tr, onAdd, disabled }: CardProps) {
  const thumb = useRef<HTMLSpanElement>(null);
  const [image, setImage] = useState<string | null | undefined>();
  useEffect(() => {
    let current = true;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      const request = group === "objects" ? dx().cinemap.cloudPreview(id) : dx().cinemap.scenePreview(id);
      request.then(data => { if (current) setImage(data); }).catch(() => { if (current) setImage(null); });
    });
    if (thumb.current) observer.observe(thumb.current);
    return () => { current = false; observer.disconnect(); };
  }, [group, id]);

  return <li data-cloud-asset={group === "objects" ? id : undefined} data-template-id={group === "scenes" ? id : undefined}>
    <button type="button" className="stage-library-card" aria-label={action} aria-description={note} title={[action, caption, note].filter(Boolean).join("\n")} disabled={disabled}
      data-testid={group === "scenes" ? `cinemap-import-${id}` : undefined} onClick={onAdd}>
      <span className="stage-library-thumb" ref={thumb}>
        {image && <img src={image} alt="" decoding="async" onError={() => setImage(null)} />}
        {image === null && <small>{tr("预览不可用", "Preview unavailable")}</small>}
      </span>
      <span className="stage-library-caption">
        <strong>{name}</strong>
        <Plus size={13} aria-hidden="true" />
        {caption && <small>{caption}</small>}
        {note && <small className="stage-library-note">{note}</small>}
      </span>
    </button>
  </li>;
}
