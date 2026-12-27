"use client";

import { useEffect, useState } from "react";
import { ActionAlert, Disclosure, useAction, type ActionError } from "@/components/posts/form";
import { SearchInput } from "@/components/posts/filters";
import { shortDateTime, weekLabel } from "@/components/posts/format";
import { AssigneeName } from "@/components/posts/post-card";
import { Button, ChannelMark, EmptyState, Select, Sheet, Skeleton, StatusBadge } from "@/components/ui";
import { vi } from "@/content/vi";
import type { AssetView, ChannelView, PostView } from "@/domain/types";
import { addDays, weekStartOf } from "@/domain/week";
import { updatePostAction } from "@/server/actions";
import { findAttachablePostsAction } from "./actions";
import { FileList, MAX_FILES, badAssetIds } from "./asset";

type Loaded = { key: string; posts?: PostView[]; total?: number; error?: ActionError };

/** Gắn các tệp đã chọn vào một bài đã có. */
export function AttachSheet({ assets, channels, onRemove, onCreate, onClose, onAttached }: {
  assets: AssetView[];
  channels: ChannelView[];
  onRemove: (ids: string[]) => void;
  /** Có khi người dùng được tạo bài. */
  onCreate?: () => void;
  onClose: () => void;
  onAttached: (post: PostView) => void;
}) {
  const [filter, setFilter] = useState<{ q?: string; week?: string; channelId?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [postId, setPostId] = useState<string | null>(null);
  const { pending, error, setError, run } = useAction();
  const key = JSON.stringify([filter, attempt]);

  useEffect(() => {
    let live = true;
    findAttachablePostsAction(filter)
      .then((r) => live && setLoaded(r.ok ? { key, ...r.data } : { key, error: { code: r.error } }))
      .catch(() => live && setLoaded({ key, error: { code: "unexpected" } }));
    return () => { live = false; };
  }, [filter, key]);

  const loading = loaded?.key !== key;
  const posts = loaded?.posts;
  const target = posts?.find((p) => p.id === postId) ?? null;
  const has = new Set(target?.media.map((a) => a.id));
  const added = assets.filter((a) => !has.has(a.id));
  const bad = badAssetIds(error?.fields);
  const missing = added.filter((a) => a.missing || bad.has(a.id));
  const tooMany = target !== null && target.media.length + added.length > MAX_FILES;
  const [weeks] = useState(() => {
    const start = addDays(weekStartOf(new Date()), -14);
    return Array.from({ length: 16 }, (_, i) => addDays(start, i * 7));
  });

  function submit() {
    if (!target || added.length === 0 || missing.length > 0 || tooMany) return;
    run(() => updatePostAction(target.id, target.version, { assetIds: [...target.media, ...added].map((a) => a.id) }), onAttached);
  }

  return (
    <Sheet open onClose={onClose} title={vi.library.choosePost} closeLabel={vi.common.close}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{vi.common.back}</Button>
          <Button type="submit" form="attach-post" busy={pending} disabled={!target || added.length === 0 || missing.length > 0 || tooMany}>
            {pending ? vi.common.saving : vi.library.attachSelected(target ? added.length : assets.length)}
          </Button>
        </>
      }>
      <form id="attach-post" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="grid gap-2 sm:grid-cols-2">
          <SearchInput id="attach-q" label={vi.library.searchPost} className="sm:col-span-2" value={filter.q ?? ""}
            onSearch={(q) => setFilter((f) => ({ ...f, q }))} />
          <Select filter aria-label={vi.common.week} value={filter.week ?? ""} onChange={(e) => setFilter((f) => ({ ...f, week: e.target.value || undefined }))}>
            <option value="">{vi.library.anyWeek}</option>
            {weeks.map((w) => <option key={w} value={w}>{weekLabel(w)}</option>)}
          </Select>
          <Select filter aria-label={vi.common.channel} value={filter.channelId ?? ""}
            onChange={(e) => setFilter((f) => ({ ...f, channelId: e.target.value || undefined }))}>
            <option value="">{vi.common.allChannels}</option>
            {channels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </div>

        <div aria-busy={loading} className="grid gap-2">
          {loading && <span role="status" className="sr-only">{vi.common.loading}</span>}
          {loading && !posts && Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-16" />)}
          {!loading && loaded?.error && (
            <div className="grid justify-items-start gap-2">
              <p role="alert" className="text-danger">{vi.errors[loaded.error.code]}</p>
              <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>{vi.common.retry}</Button>
            </div>
          )}
          {!loading && posts?.length === 0 && (
            <EmptyState title={filter.q || filter.week || filter.channelId ? vi.common.noResults : vi.library.noPosts}
              action={onCreate && <Button variant="secondary" onClick={onCreate}>{vi.common.createPost}</Button>} />
          )}
          {posts && posts.length > 0 && (
            <fieldset className={`divide-y divide-line ${loading ? "opacity-60" : ""}`}>
              <legend className="sr-only">{vi.library.choosePost}</legend>
              {posts.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-start gap-3 rounded-ui px-2 py-3 hover:bg-subtle has-checked:bg-brand-soft">
                  <input type="radio" name="attach-target" value={p.id} checked={p.id === postId}
                    onChange={() => { setPostId(p.id); setError(null); }} className="mt-0.5 size-5 shrink-0 accent-brand" />
                  <span className="grid min-w-0 gap-1">
                    <span className="line-clamp-2 font-semibold wrap-anywhere">{p.title}</span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <ChannelMark kind={p.channel.kind} label={p.channel.name} />
                      <span>{shortDateTime(p.scheduledAt)}</span>
                    </span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <AssigneeName post={p} avatar={false} />
                      <StatusBadge status={p.status} label={vi.status[p.status]} />
                      <span className="text-meta text-muted">{vi.library.files(p.media.length)}</span>
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}
          {!loading && posts && loaded.total! > posts.length && <p className="text-meta text-muted">{vi.library.firstPosts(posts.length)}</p>}
        </div>

        {target && (
          <div className="grid gap-2 border-t border-line pt-4">
            <p role="status">{added.length ? vi.library.attachSummary(target.media.length, added.length) : vi.library.allAttached}</p>
            {target.status === "approved" && <p className="text-muted">{vi.post.approvedHint}</p>}
            {tooMany && <p role="alert" className="text-danger">{vi.library.maxFiles(MAX_FILES)}</p>}
          </div>
        )}
        {missing.length > 0 ? (
          <div role="alert" className="grid justify-items-start gap-2 rounded-ui bg-danger-soft p-3 text-danger">
            <p>{vi.library.badFiles(missing.length)}</p>
            <Button variant="secondary" onClick={() => { onRemove(missing.map((a) => a.id)); setError(null); }}>{vi.library.removeBad}</Button>
          </div>
        ) : (
          <ActionAlert error={error} onReload={() => { setError(null); setAttempt((n) => n + 1); }} />
        )}
        <Disclosure label={vi.library.selected(assets.length)}>
          <FileList assets={assets} badIds={bad} onRemove={(id) => onRemove([id])} />
        </Disclosure>
      </form>
    </Sheet>
  );
}
