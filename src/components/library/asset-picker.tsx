"use client";

import { useEffect, useState } from "react";
import { ActionAlert, type ActionError } from "@/components/posts/form";
import { SearchInput } from "@/components/posts/filters";
import { Button, Checkbox, EmptyState, Select, Sheet, Skeleton } from "@/components/ui";
import { vi } from "@/content/vi";
import { ASSET_KINDS, type AssetView } from "@/domain/types";
import { findAssetsAction, type AssetFilter, type AssetPage } from "./actions";
import { AssetThumb, MAX_FILES, assetMeta } from "./asset";

type Loaded = { key: string; data?: AssetPage & { pageSize: number }; error?: ActionError };

/** Chọn tư liệu từ kho để gắn vào bài. Lựa chọn giữ nguyên khi đổi bộ lọc hoặc sang trang. */
export function AssetPicker({ attached, busy, error, onAdd, onClose }: {
  /** Tệp bài đã có: hiện dấu chọn và khoá. */
  attached: readonly AssetView[];
  busy?: boolean;
  error?: ActionError | null;
  onAdd: (assets: AssetView[]) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<AssetFilter>({ usage: "unused", page: 1 });
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [picked, setPicked] = useState<ReadonlyMap<string, AssetView>>(new Map());
  const key = JSON.stringify([filter, attempt]);

  useEffect(() => {
    let live = true;
    findAssetsAction(filter)
      .then((r) => live && setLoaded(r.ok ? { key, data: r.data } : { key, error: { code: r.error } }))
      .catch(() => live && setLoaded({ key, error: { code: "unexpected" } }));
    return () => { live = false; };
  }, [filter, key]);

  const loading = loaded?.key !== key;
  const data = loaded?.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const page = filter.page ?? 1;
  const has = new Set(attached.map((a) => a.id));
  const room = MAX_FILES - has.size - picked.size;
  const change = (patch: AssetFilter) => setFilter((f) => ({ ...f, page: 1, ...patch }));
  const toggle = (asset: AssetView) =>
    setPicked((old) => {
      const next = new Map(old);
      if (!next.delete(asset.id)) next.set(asset.id, asset);
      return next;
    });

  return (
    <Sheet open onClose={onClose} title={vi.post.addMedia} closeLabel={vi.common.close} className="max-w-3xl!"
      footer={
        <>
          <span role="status" className="mr-auto font-medium">{vi.library.selected(picked.size)}</span>
          <Button variant="secondary" onClick={onClose}>{vi.common.back}</Button>
          <Button busy={busy} disabled={picked.size === 0} onClick={() => onAdd([...picked.values()])}>
            {busy ? vi.common.saving : vi.library.addToPost(picked.size)}
          </Button>
        </>
      }>
      <div className="grid gap-4">
        <ActionAlert error={error ?? null} />
        <div className="grid gap-2 sm:grid-cols-2">
          <SearchInput id="picker-q" label={vi.library.search} value={filter.q ?? ""} onSearch={(q) => change({ q })} />
          <Select filter aria-label={vi.library.folder} value={filter.folder ?? ""} onChange={(e) => change({ folder: e.target.value || undefined })}>
            <option value="">{vi.library.allFolders}</option>
            {data?.folders.map((f) => <option key={f}>{f}</option>)}
          </Select>
          <Select filter aria-label={vi.library.kind} value={filter.kind ?? ""}
            onChange={(e) => change({ kind: ASSET_KINDS.find((k) => k === e.target.value) })}>
            <option value="">{vi.library.allKinds}</option>
            {ASSET_KINDS.map((k) => <option key={k} value={k}>{vi.assetKind[k]}</option>)}
          </Select>
          <Select filter aria-label={vi.library.usage} value={filter.usage ?? ""}
            onChange={(e) => change({ usage: e.target.value === "used" || e.target.value === "unused" ? e.target.value : undefined })}>
            <option value="unused">{vi.library.unused}</option>
            <option value="used">{vi.library.used}</option>
            <option value="">{vi.library.usageAll}</option>
          </Select>
        </div>
        {room <= 0 && <p role="status" className="text-warning">{vi.library.maxFiles(MAX_FILES)}</p>}
        <div aria-busy={loading} className="grid gap-4">
          {loading && <span role="status" className="sr-only">{vi.common.loading}</span>}
          {loading && !data && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="aspect-[4/3]" />)}
            </div>
          )}
          {!loading && loaded?.error && (
            <div className="grid justify-items-start gap-2">
              <p role="alert" className="text-danger">{vi.errors[loaded.error.code]}</p>
              <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>{vi.common.retry}</Button>
            </div>
          )}
          {data && data.items.length === 0 && !loading && (
            <EmptyState title={filter.q || filter.folder || filter.kind ? vi.common.noResults : filter.usage === "unused" ? vi.library.noUnused : vi.library.empty}
              action={<Button variant="secondary" onClick={() => setFilter({ page: 1 })}>{vi.library.usageAll}</Button>} />
          )}
          {data && (
            <ul className={`grid grid-cols-2 gap-3 sm:grid-cols-4 ${loading ? "opacity-60" : ""}`}>
              {data.items.map((asset) => {
                const fixed = has.has(asset.id);
                const checked = fixed || picked.has(asset.id);
                return (
                  <li key={asset.id} className={`grid content-start gap-1 rounded-panel border-2 p-1.5 ${checked ? "border-brand" : "border-transparent"}`}>
                    <AssetThumb asset={asset} />
                    <Checkbox checked={checked} disabled={fixed || (!checked && room <= 0)} onChange={() => toggle(asset)}
                      className="items-start! py-1" label={<span className="line-clamp-2 wrap-anywhere">{asset.name}</span>} />
                    <span className="text-meta text-muted">{assetMeta(asset)}</span>
                  </li>
                );
              })}
            </ul>
          )}
          {data && pages > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button variant="secondary" disabled={page <= 1 || loading} onClick={() => change({ page: page - 1 })}>{vi.common.previous}</Button>
              <span>{vi.common.page(page, pages)}</span>
              <Button variant="secondary" disabled={page >= pages || loading} onClick={() => change({ page: page + 1 })}>{vi.common.next}</Button>
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}
