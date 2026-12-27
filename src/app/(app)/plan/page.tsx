import type { Metadata } from "next";
import { PlanView, type PlanParams } from "@/components/posts/plan-view";
import { vi } from "@/content/vi";
import { POST_STATUSES } from "@/domain/types";
import { normalizeWeek, vnDate, weekRange } from "@/domain/week";
import { listChannels, listMembers } from "@/server/admin";
import { listPosts } from "@/server/posts";
import { requireActor } from "@/server/session";

export const metadata: Metadata = { title: `${vi.plan.title} · ${vi.nav.brand}` };

export default async function PlanPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const actor = await requireActor();
  const query = await searchParams;
  const one = (key: string) => {
    const value = query[key];
    return (typeof value === "string" && value.slice(0, 100)) || undefined;
  };
  const week = normalizeWeek(one("week"));
  const status = POST_STATUSES.find((s) => s === one("status"));
  const params: PlanParams = {
    view: one("view") === "channel" ? "channel" : undefined,
    channel: one("channel"),
    person: one("person"),
    status,
    cancelled: one("cancelled") === "1" ? "1" : undefined,
  };
  const [all, allChannels, members] = await Promise.all([
    listPosts(weekRange(week)),
    listChannels(),
    listMembers({ activeOnly: true }),
  ]);
  const posts = all.filter((p) =>
    (!params.channel || p.channel.id === params.channel)
    && (!params.person || (params.person === "none" ? !p.assignee : p.assignee?.id === params.person))
    && (status ? p.status === status : params.cancelled || p.status !== "cancelled"));

  return (
    <PlanView
      actor={actor}
      week={week}
      today={vnDate(new Date())}
      params={params}
      posts={posts}
      channels={allChannels.filter((c) => c.active)}
      shownChannels={allChannels.filter((c) => c.active || c.id === params.channel || all.some((p) => p.channel.id === c.id))}
      members={members}
    />
  );
}
