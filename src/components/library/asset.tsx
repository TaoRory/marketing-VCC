"use client";

import { Download, ExternalLink, File, FileText, Film, Image as ImageIcon, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge, ChannelMark, Dialog, IconButton, Skeleton, StatusBadge } from "@/components/ui";
import { fullDateTime, postHref, shortDateTime } from "@/components/posts/format";
import { vi } from "@/content/vi";
import type { AssetView, ErrorCode, PostView } from "@/domain/types";
import { postsUsingAssetAction } from "./actions";

export const MAX_FILES = 50;

const kindIcon = { image: ImageIcon, video: Film, document: FileText, other: File };

export function fileSize(bytes: number | null): string | null {
  if (bytes === null) return null;
  const mb = bytes / 1024 / 1024;
  const format = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  return mb >= 1024 ? `${format(mb / 1024)} GB` : mb >= 0.1 ? `${format(mb)} MB` : `${format(Math.max(bytes / 1024, 0.1))} KB`;
}

/** Ảnh thu nhỏ 4:3; tệp không phải ảnh hay video thì hiện biểu tượng và loại. */
export function AssetThumb({ asset, size = "thumb", className = "" }: { asset: AssetView; size?: "thumb" | "large"; className?: string }) {
  const Icon = kindIcon[asset.kind];
  const visual = asset.kind === "image" || asset.kind === "video";
  const [failed, setFailed] = useState(false);
  return (
    <span className={`relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-ui bg-subtle text-muted ${className}`}>
      {visual && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element -- ảnh riêng tư qua route có kiểm phiên, đã đúng cỡ
        <img src={`/api/media/${asset.id}?size=${size}`} alt="" loading="lazy" onError={() => setFailed(true)}
          className={`size-full ${size === "large" ? "object-contain" : "object-cover"}`} />
      ) : (
        <Icon size={28} aria-hidden />
      )}
      {asset.kind === "video" && !failed && size === "thumb" && (
        <span className="absolute right-1 bottom-1 rounded bg-surface p-1 text-ink"><Film size={14} aria-hidden /></span>
      )}
    </span>
  );
}

export const assetMeta = (asset: AssetView) => [vi.assetKind[asset.kind], fileSize(asset.sizeBytes)].filter(Boolean).join(" · ");

export function MissingBadge() {
  return <Badge tone="danger">{vi.library.missing}</Badge>;
}

const link = "ui-target inline-flex items-center gap-2 rounded-ui border border-brand bg-surface px-3 font-semibold text-brand hover:bg-brand-soft";

export function AssetPreview({ asset, from, onClose }: { asset: AssetView; from?: string; onClose: () => void }) {
  const [usage, setUsage] = useState<{ posts?: PostView[]; error?: ErrorCode } | null>(null);
  useEffect(() => {
    let live = true;
    postsUsingAssetAction(asset.id)
      .then((r) => live && setUsage(r.ok ? { posts: r.data } : { error: r.error }))
      .catch(() => live && setUsage({ error: "unexpected" }));
    return () => { live = false; };
  }, [asset.id]);

  const facts: [string, string | null][] = [
    [vi.library.kind, vi.assetKind[asset.kind]],
    [vi.library.size, fileSize(asset.sizeBytes)],
    [vi.library.folder, asset.folderPath || null],
    [vi.library.modified, asset.driveModifiedAt && fullDateTime(asset.driveModifiedAt)],
  ];
  return (
    <Dialog open onClose={onClose} title={vi.library.preview} closeLabel={vi.common.close} className="max-w-3xl!"
      footer={
        <>
          {asset.webViewLink && /^https:\/\//.test(asset.webViewLink) && (
            <a href={asset.webViewLink} target="_blank" rel="noreferrer" className={link}>
              <ExternalLink size={18} aria-hidden />{vi.library.openFile}
            </a>
          )}
          {!asset.missing && (
            <a href={`/api/media/${asset.id}/download`} download className={link}>
              <Download size={18} aria-hidden />{vi.library.download}
            </a>
          )}
        </>
      }>
      <div className="grid gap-4">
        {asset.kind === "video" && !asset.missing ? (
          <video controls preload="none" poster={`/api/media/${asset.id}?size=large`} src={`/api/media/${asset.id}/download`}
            aria-label={asset.name} className="max-h-[50dvh] w-full rounded-ui bg-subtle" />
        ) : (
          <AssetThumb asset={asset} size="large" className="max-h-[50dvh] w-full" />
        )}
        <p className="font-semibold wrap-anywhere">{asset.name}</p>
        {asset.missing && <div className="grid justify-items-start gap-1"><MissingBadge /><p>{vi.library.missingHint}</p></div>}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1">
          {facts.map(([label, value]) => value && (
            <div key={label} className="contents"><dt className="text-muted">{label}</dt><dd className="wrap-anywhere">{value}</dd></div>
          ))}
        </dl>
        <section aria-busy={!usage} className="grid gap-2">
          <h3 className="font-semibold">{vi.library.usedIn(usage?.posts?.length ?? asset.usedCount)}</h3>
          {!usage && <><Skeleton /><span className="sr-only">{vi.common.loading}</span></>}
          {usage?.error && <p role="alert" className="text-danger">{vi.errors[usage.error]}</p>}
          <ul className="grid gap-2">
            {usage?.posts?.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Link href={postHref(p.id, from)} className="font-medium underline wrap-anywhere">{p.title}</Link>
                <ChannelMark kind={p.channel.kind} label={p.channel.name} />
                <span>{shortDateTime(p.scheduledAt)}</span>
                <StatusBadge status={p.status} label={vi.status[p.status]} />
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Dialog>
  );
}

/** Danh sách tệp đã chọn, gỡ được từng tệp. */
export function FileList({ assets, onRemove, badIds }: { assets: AssetView[]; onRemove: (id: string) => void; badIds?: ReadonlySet<string> }) {
  return (
    <ul className="grid gap-2">
      {assets.map((asset) => (
        <li key={asset.id} className="flex items-center gap-3">
          <AssetThumb asset={asset} className="w-14 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 wrap-anywhere">{asset.name}</span>
            {asset.missing || badIds?.has(asset.id)
              ? <MissingBadge />
              : <span className="text-meta text-muted">{assetMeta(asset)}</span>}
          </span>
          <IconButton label={vi.library.deselect(asset.name)} onClick={() => onRemove(asset.id)}><X aria-hidden /></IconButton>
        </li>
      ))}
    </ul>
  );
}

/** id các tệp máy chủ báo không còn dùng được: fields.assetIds = ["not_found:<id>", ...] */
export function badAssetIds(fields?: Record<string, string[]>): Set<string> {
  return new Set((fields?.assetIds ?? []).filter((m) => m.startsWith("not_found:")).map((m) => m.slice("not_found:".length)));
}
