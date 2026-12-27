import type { Metadata } from "next";
import { LibraryView } from "@/components/library/library-view";
import { vi } from "@/content/vi";
import { ASSET_KINDS } from "@/domain/types";
import { listChannels, listMembers } from "@/server/admin";
import { driveFolderUrl, lastSync, listAssets } from "@/server/library";
import { requireActor } from "@/server/session";

export const metadata: Metadata = { title: `${vi.library.title} · ${vi.nav.brand}` };

const PAGE_SIZE = 20;

export default async function LibraryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireActor();
  const query = await searchParams;
  const one = (key: string) => {
    const value = query[key];
    return (typeof value === "string" && value.slice(0, 1000)) || undefined;
  };
  const kind = ASSET_KINDS.find((k) => k === one("kind"));
  const missing = one("missing") === "1" ? "1" : undefined;
  const usage = ["unused", "used", "all"].find((u) => u === one("usage"));
  const wanted = Math.max(1, Math.trunc(Number(one("page"))) || 1);
  const params = { q: one("q"), folder: one("folder"), kind, usage, missing };
  const admin = actor.role === "admin";
  const filter = {
    q: params.q,
    folder: params.folder,
    kind,
    missing: Boolean(missing),
    usage: usage === "all" || (missing && !usage) ? undefined : usage === "used" ? ("used" as const) : ("unused" as const),
    pageSize: PAGE_SIZE,
  };

  const [first, sync, channels, members] = await Promise.all([
    listAssets({ ...filter, page: wanted }),
    lastSync(),
    listChannels({ activeOnly: true }),
    admin ? listMembers({ activeOnly: true }) : [],
  ]);
  // Trang vượt quá số trang (vd. vừa dùng hết tệp ở trang cuối): lùi về trang cuối có thật.
  const page = Math.min(wanted, Math.max(1, Math.ceil(first.total / PAGE_SIZE)));
  const result = page === wanted ? first : await listAssets({ ...filter, page });
  const libraryEmpty = result.total === 0 && (await listAssets({ pageSize: 1 })).total === 0;

  return (
    <LibraryView
      actor={actor}
      params={{ ...params, page: page > 1 ? String(page) : undefined }}
      items={result.items}
      total={result.total}
      page={page}
      pageSize={PAGE_SIZE}
      folders={result.folders}
      libraryEmpty={libraryEmpty}
      sync={sync && { finishedAt: sync.finishedAt, ok: sync.ok === true, running: !sync.finishedAt }}
      driveUrl={driveFolderUrl()}
      channels={channels}
      members={members}
    />
  );
}
