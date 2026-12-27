import type { Metadata } from "next";
import { PostTitle, fullDateTime } from "@/components/posts";
import { AssigneeName, PostBadges } from "@/components/posts/post-card";
import { buildQuery } from "@/components/posts/format";
import { ChannelMark, EmptyState, PageHeader, TableShell } from "@/components/ui";
import { vi } from "@/content/vi";
import type { PostView } from "@/domain/types";
import { listPosts } from "@/server/posts";
import { requireActor } from "@/server/session";

const t = vi.search;
export const metadata: Metadata = { title: `${t.title} | ${vi.nav.brand}` };

const LIMIT = 100;

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  await requireActor();
  const { q: raw } = await searchParams;
  // Chữ có dấu gõ hoặc dán từ máy Mac có thể là dạng tách dấu, khác với dạng lưu trong bài.
  const q = (typeof raw === "string" ? raw : "").normalize("NFC").trim().slice(0, 200);
  const fold = (s: string) => s.normalize("NFC").toLocaleLowerCase("vi");
  // listPosts tìm cả trong yêu cầu và nội dung; ở đây chỉ giữ bài khớp tiêu đề, lịch mới nhất trước.
  const found = q ? (await listPosts({ q })).filter(p => fold(p.title).includes(fold(q))).reverse() : [];
  const shown = found.slice(0, LIMIT);
  const from = buildQuery("/search", { q });

  return (
    <div className="grid gap-section">
      <PageHeader title={t.title} description={q ? t.description(q) : t.prompt} />
      {q && found.length === 0 && <EmptyState title={t.empty(q)} description={t.emptyHint} />}
      {shown.length > 0 && (
        <section aria-label={t.title} className="grid min-w-0 gap-3">
          <p role="status" className="text-muted">{found.length > LIMIT ? t.limited(LIMIT, found.length) : t.count(found.length)}</p>
          <TableShell label={t.title} wrapperClassName="hidden md:block">
            <thead>
              <tr>
                <th scope="col">{vi.common.post}</th>
                <th scope="col">{vi.common.status}</th>
                <th scope="col">{vi.common.channel}</th>
                <th scope="col">{vi.common.assignee}</th>
                <th scope="col">{vi.common.scheduledAt}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(post => (
                <tr key={post.id}>
                  <td className="min-w-56"><PostTitle post={post} from={from} /></td>
                  <td><PostBadges post={post} /></td>
                  <td><ChannelMark kind={post.channel.kind} label={post.channel.name} /></td>
                  <td><AssigneeName post={post} /></td>
                  <td><Dates post={post} /></td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <ul className="ui-list md:hidden">
            {shown.map(post => (
              <li key={post.id} className="grid gap-1.5 py-3">
                <PostTitle post={post} from={from} />
                <PostBadges post={post} />
                <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <ChannelMark kind={post.channel.kind} label={post.channel.name} />
                  <AssigneeName post={post} avatar={false} />
                </span>
                <Dates post={post} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Kết quả trải nhiều tuần nên ngày luôn có năm. */
function Dates({ post }: { post: PostView }) {
  return (
    <span className="block">
      <span className="md:hidden">{vi.common.scheduledAt}: </span>
      <span className="whitespace-nowrap">{fullDateTime(post.scheduledAt)}</span>
      {post.publishedAt && (
        <span className="block text-meta text-muted">{vi.common.publishedAt}: <span className="whitespace-nowrap">{fullDateTime(post.publishedAt)}</span></span>
      )}
    </span>
  );
}
