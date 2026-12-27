import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { safeFrom } from "@/components/posts/format";
import { PostDetail } from "@/components/posts/post-detail";
import { vi } from "@/content/vi";
import { vnDate, vnTime } from "@/domain/week";
import { listChannels, listMembers } from "@/server/admin";
import { getPost } from "@/server/posts";
import { requireActor } from "@/server/session";

export const metadata: Metadata = { title: `${vi.post.title} · ${vi.nav.brand}` };

export default async function PostPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const actor = await requireActor();
  const [{ id }, { from }] = await Promise.all([params, searchParams]);
  const admin = actor.role === "admin";
  const [found, channels, members] = await Promise.all([
    getPost(id),
    admin ? listChannels({ activeOnly: true }) : [],
    admin ? listMembers({ activeOnly: true }) : [],
  ]);
  if (!found) notFound();
  const now = new Date();
  return (
    // Đổi bài thì bỏ hết trạng thái của bài trước.
    <PostDetail key={found.post.id} actor={actor} post={found.post} events={found.events} siblings={found.siblings}
      channels={channels} members={members} from={safeFrom(from)} now={{ date: vnDate(now), time: vnTime(now) }} />
  );
}
