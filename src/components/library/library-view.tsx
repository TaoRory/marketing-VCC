"use client";

import { ExternalLink, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { CreatePostSheet } from "@/components/posts/create-post-sheet";
import { FilterFields, SearchInput, useUrlFilters } from "@/components/posts/filters";
import { buildQuery, fullDateTime, postHref } from "@/components/posts/format";
import { useSessionValue } from "@/components/posts/session-store";
import { useToast } from "@/components/posts/toast-provider";
import { Button, Checkbox, EmptyState, PageHeader, Select } from "@/components/ui";
import { vi } from "@/content/vi";
import { ASSET_KINDS, type Actor, type AssetView, type ChannelView, type ErrorCode, type MemberView } from "@/domain/types";
import { vnDate, weekStartOfYmd } from "@/domain/week";
import { syncDriveAction } from "@/server/drive/actions";
import { assetsByIdsAction } from "./actions";
import { AssetPreview, AssetThumb, FileList, MissingBadge, assetMeta } from "./asset";
import { AttachSheet } from "./attach-sheet";

export type LibraryParams = { q?: string; folder?: string; kind?: string; usage?: string; missing?: string; page?: string };

export type LibraryViewProps = {
  actor: Actor;
  params: LibraryParams;
  items: AssetView[];
  total: number;
  page: number;
  pageSize: number;
  folders: string[];
  /** Kho có tệp nào không, để phân biệt kho trống với lọc rỗng. */
  libraryEmpty: boolean;
  sync: { finishedAt: Date | null; ok: boolean; running: boolean } | null;
  driveUrl: string | null;
  channels: ChannelView[];
  members: MemberView[];
};

const NO_IDS: string[] = [];
function parseIds(raw: string | null): string[] {
  try {
    const ids: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : NO_IDS;
  } catch {
    return NO_IDS;
  }
}

export function LibraryView(props: LibraryViewProps) {
  const { actor, params, items, total, page, pageSize, folders, libraryEmpty, channels, members } = props;
  const admin = actor.role === "admin";
  const router = useRouter();
  const toast = useToast();
  const filters = useUrlFilters("/library", params);
  const change = (patch: LibraryParams) => filters.set({ ...patch, page: patch.page });
  const here = buildQuery("/library", params);

  // Lựa chọn: danh sách id trong sessionStorage theo tài khoản, độc lập với trang và bộ lọc đang xem.
  const [rawIds, setRawIds] = useSessionValue(`vcc-library:${actor.id}`);
  const ids = useMemo(() => parseIds(rawIds), [rawIds]);
  const [known, setKnown] = useState<ReadonlyMap<string, AssetView>>(new Map());
  const [lookupFailed, setLookupFailed] = useState(false);
  const onPage = new Map(items.map((a) => [a.id, a]));
  const lookup = (id: string) => onPage.get(id) ?? known.get(id);
  const selected = ids.flatMap((id) => lookup(id) ?? []);
  const unknown = ids.filter((id) => !lookup(id)).join();
  const saveIds = (next: string[]) => setRawIds(next.length ? JSON.stringify([...new Set(next)]) : null);
  const remember = (assets: AssetView[]) => setKnown((old) => new Map([...old, ...assets.map((a) => [a.id, a] as const)]));

  useEffect(() => {
    if (!unknown || lookupFailed) return;
    let live = true;
    assetsByIdsAction(unknown.split(","))
      .then((r) => {
        if (!live) return;
        if (!r.ok) return setLookupFailed(true);
        const found = new Set(r.data.map((a) => a.id));
        setKnown((old) => new Map([...old, ...r.data.map((a) => [a.id, a] as const)]));
        const gone = unknown.split(",").filter((id) => !found.has(id));
        if (gone.length) setRawIds(JSON.stringify(ids.filter((id) => !gone.includes(id))));
      })
      .catch(() => live && setLookupFailed(true));
    return () => { live = false; };
  }, [unknown, lookupFailed, ids, setRawIds]);

  const toggle = (asset: AssetView) => {
    remember([asset]);
    saveIds(ids.includes(asset.id) ? ids.filter((id) => id !== asset.id) : [...ids, asset.id]);
  };
  const remove = (gone: string[]) => saveIds(ids.filter((id) => !gone.includes(id)));

  const [preview, setPreview] = useState<AssetView | null>(null);
  const [mode, setMode] = useState<"create" | "attach" | null>(null);
  const selectable = items.filter((a) => !a.missing);
  const pageSelected = selectable.length > 0 && selectable.every((a) => ids.includes(a.id));
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const active = [params.q, params.folder, params.kind, params.usage, params.missing].filter(Boolean).length;
  const clear = () => filters.set({ q: undefined, folder: undefined, kind: undefined, usage: undefined, missing: undefined, page: undefined });

  return (
    <div className="grid gap-4">
      <PageHeader title={vi.library.title} description={vi.library.hint}>
        <SyncPanel sync={props.sync} driveUrl={props.driveUrl} admin={admin} />
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput id="library-q" label={vi.library.search} value={params.q ?? ""} className="w-auto! min-w-0 flex-1 md:max-w-80"
          onSearch={(q) => change({ q: q || undefined })} />
        <FilterFields active={active - (params.q ? 1 : 0)} onClear={clear}>
          {() => (
            <>
              <Select filter aria-label={vi.library.folder} className="md:w-48!" value={params.folder ?? ""}
                onChange={(e) => change({ folder: e.target.value || undefined })}>
                <option value="">{vi.library.allFolders}</option>
                {folders.map((f) => <option key={f}>{f}</option>)}
              </Select>
              <Select filter aria-label={vi.library.kind} className="md:w-40!" value={params.kind ?? ""}
                onChange={(e) => change({ kind: e.target.value || undefined })}>
                <option value="">{vi.library.allKinds}</option>
                {ASSET_KINDS.map((k) => <option key={k} value={k}>{vi.assetKind[k]}</option>)}
              </Select>
              {/* Mặc định là chưa dùng; "all" mới bỏ lọc. */}
              <Select filter aria-label={vi.library.usage} className="md:w-52!" value={params.usage ?? (params.missing ? "all" : "unused")}
                onChange={(e) => change({ usage: e.target.value === "unused" && !params.missing ? undefined : e.target.value })}>
                <option value="unused">{vi.library.unused}</option>
                <option value="used">{vi.library.used}</option>
                <option value="all">{vi.library.usageAll}</option>
              </Select>
              <Checkbox label={vi.library.onlyMissing} checked={params.missing === "1"}
                onChange={(e) => change({ missing: e.target.checked ? "1" : undefined, usage: undefined })} />
            </>
          )}
        </FilterFields>
      </div>

      <section aria-label={vi.library.title} aria-busy={filters.pending} className={`grid gap-4 ${filters.pending ? "opacity-60" : ""}`}>
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-3">
          <p role="status">{filters.pending ? vi.common.loading : vi.library.files(total)}</p>
          {selectable.length > 0 && (
            <Button variant="ghost" onClick={() => {
              const pageIds = selectable.map((a) => a.id);
              remember(selectable);
              saveIds(pageSelected ? ids.filter((id) => !pageIds.includes(id)) : [...ids, ...pageIds]);
            }}>
              {pageSelected ? vi.library.pageDeselect : vi.library.pageSelectAll}
            </Button>
          )}
        </div>
        {items.length === 0 ? (
          libraryEmpty
            ? <EmptyState title={vi.library.empty} description={admin ? vi.library.hint : vi.library.emptyHint} />
            : active === 0
              ? <EmptyState title={vi.library.noUnused} action={<Button variant="secondary" onClick={() => change({ usage: "all" })}>{vi.library.usageAll}</Button>} />
              : <EmptyState title={vi.common.noResults} action={<Button variant="secondary" onClick={clear}>{vi.common.clearFilters}</Button>} />
        ) : (
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 min-[60rem]:grid-cols-4 xl:grid-cols-5">
            {items.map((asset) => {
              const checked = ids.includes(asset.id);
              return (
                <li key={asset.id} className={`relative grid content-start gap-1.5 ui-card p-2.5 ${checked ? "border-brand! ring-1 ring-brand" : ""}`}>
                  <button type="button" onClick={() => setPreview(asset)} aria-label={vi.library.largePreview(asset.name)} className="rounded-ui">
                    <AssetThumb asset={asset} />
                  </button>
                  {asset.missing ? (
                    <><span className="line-clamp-2 font-medium wrap-anywhere">{asset.name}</span><MissingBadge /></>
                  ) : (
                    <Checkbox checked={checked} onChange={() => toggle(asset)} className="items-start! py-1"
                      label={<span className="line-clamp-2 font-medium wrap-anywhere">{asset.name}</span>} />
                  )}
                  <span className="text-meta text-muted">{assetMeta(asset)}</span>
                  <span className="text-meta">{asset.usedCount ? vi.library.usedIn(asset.usedCount) : vi.library.unused}</span>
                </li>
              );
            })}
          </ul>
        )}
        {pages > 1 && (
          <nav aria-label={vi.common.page(page, pages)} className="flex flex-wrap items-center justify-center gap-3">
            <Button variant="secondary" disabled={page <= 1 || filters.pending} onClick={() => change({ page: String(page - 1) })}>{vi.common.previous}</Button>
            <span>{vi.common.page(page, pages)}</span>
            <Button variant="secondary" disabled={page >= pages || filters.pending} onClick={() => change({ page: String(page + 1) })}>{vi.common.next}</Button>
          </nav>
        )}
      </section>

      {ids.length > 0 && (
        <section aria-label={vi.library.selected(ids.length)}
          className="sticky bottom-0 z-10 -mx-gutter shadow-[0_-4px_12px_rgb(50_42_40_/_8%)] grid gap-2 border-t border-line bg-surface px-gutter pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {lookupFailed && (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-danger">
              <p>{vi.library.selectionLost}</p>
              <Button variant="secondary" onClick={() => setLookupFailed(false)}>{vi.common.retry}</Button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <details className="group min-w-0 flex-1 open:basis-full">
              <summary className="ui-target flex cursor-pointer items-center gap-2 font-semibold">
                <span role="status">{vi.library.selected(ids.length)}</span>
                <span className="font-medium text-brand underline group-open:hidden max-sm:sr-only">{vi.library.showSelected}</span>
              </summary>
              <div className="max-h-[40dvh] overflow-y-auto p-1">
                <FileList assets={selected} onRemove={(id) => remove([id])} />
              </div>
            </details>
            <Button variant="ghost" onClick={() => setRawIds(null)}>{vi.common.clearSelection}</Button>
            <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
              <Button variant={admin ? "secondary" : "primary"} disabled={selected.length === 0} onClick={() => setMode("attach")}>{vi.library.attach}</Button>
              {admin && <Button disabled={selected.length === 0} onClick={() => setMode("create")}>{vi.common.createPost}</Button>}
            </div>
          </div>
        </section>
      )}

      {preview && <AssetPreview asset={preview} from={here} onClose={() => setPreview(null)} />}
      {mode === "create" && (
        <CreatePostSheet channels={channels} members={members} assets={selected} defaultDate={vnDate(new Date())}
          onAssetsChange={(assets) => { remember(assets); saveIds(assets.map((a) => a.id)); }}
          onClose={() => setMode(null)}
          onCreated={(created, firstDate) => {
            setRawIds(null);
            setMode(null);
            toast(vi.post.created(created.length));
            router.push(created.length === 1 ? postHref(created[0], here) : buildQuery("/plan", { week: weekStartOfYmd(firstDate) }));
          }} />
      )}
      {mode === "attach" && (
        <AttachSheet assets={selected} channels={channels} onRemove={remove} onClose={() => setMode(null)}
          onCreate={admin ? () => setMode("create") : undefined}
          onAttached={(post) => {
            setRawIds(null);
            setMode(null);
            toast(vi.library.attached(post.title));
          }} />
      )}
    </div>
  );
}

function SyncPanel({ sync, driveUrl, admin }: Pick<LibraryViewProps, "sync" | "driveUrl"> & { admin: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<ErrorCode | null>(null);
  const toast = useToast();
  const run = () => {
    setError(null);
    start(async () => {
      const result = await syncDriveAction().catch(() => ({ ok: false, error: "unexpected" }) as const);
      if (result.ok) toast(vi.library.synced(result.data.added, result.data.updated, result.data.missing));
      else setError(result.error);
    });
  };
  return (
    <div className="grid gap-2 md:justify-items-end">
      <p className="text-muted" aria-live="polite">
        {!sync ? vi.library.neverSynced
          : sync.running ? vi.library.syncing
          : sync.ok && sync.finishedAt ? `${vi.library.lastSync}: ${fullDateTime(sync.finishedAt)}`
          : vi.library.syncFailed}
      </p>
      <div className="flex flex-wrap gap-2">
        {driveUrl && (
          <a href={driveUrl} target="_blank" rel="noreferrer"
            className="ui-target inline-flex items-center gap-2 rounded-ui border border-brand bg-surface px-3 font-semibold text-brand hover:bg-brand-soft">
            <ExternalLink size={18} aria-hidden />{vi.library.openDrive}
          </a>
        )}
        {admin && (
          <Button variant="secondary" busy={pending} onClick={run}>
            <RefreshCw size={18} aria-hidden />{pending ? vi.library.syncing : vi.library.sync}
          </Button>
        )}
      </div>
      {error && <p role="alert" className="max-w-md text-danger">{error === "conflict" ? vi.library.syncRunning : vi.errors[error]}</p>}
    </div>
  );
}
