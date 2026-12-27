import type { Metadata } from "next";
import { YEAR_PLAN_VIEWS, YearPlanView } from "@/components/posts/year-plan-view";
import { EmptyState, PageHeader } from "@/components/ui";
import { vi } from "@/content/vi";
import { addDays, fromVn, vnDate, weekStartOf } from "@/domain/week";
import { listChannels } from "@/server/admin";
import { listPosts } from "@/server/posts";
import { requireActor } from "@/server/session";
import { getYearPlan } from "@/server/year-plan";

export const metadata: Metadata = { title: `${vi.nav.yearPlan} · ${vi.nav.brand}` };

export default async function YearPlanPage({ searchParams }: PageProps<"/year-plan">) {
  await requireActor();
  const { view: param } = await searchParams;
  const plan = await getYearPlan();
  if (!plan) {
    return (
      <div className="grid gap-section">
        <PageHeader title={vi.nav.yearPlan} />
        <EmptyState title={vi.yearPlan.empty} description={vi.yearPlan.emptyHint} />
      </div>
    );
  }
  const now = new Date();
  const thisWeek = weekStartOf(now);
  // Tuần đầu tiên có thể bắt đầu từ cuối năm trước; thẻ "Tuần này" cần cả tuần hiện tại.
  const from = [thisWeek, plan.weeks[0]?.start, `${plan.year}-01-01`].filter(Boolean).sort()[0]!;
  const to = [addDays(thisWeek, 14), `${plan.year + 1}-01-01`].sort()[1];
  const [posts, channels] = await Promise.all([listPosts({ from: fromVn(from), to: fromVn(to) }), listChannels()]);
  const ids = new Set(plan.channels.map((c) => c.id));
  return (
    <YearPlanView
      plan={plan}
      view={YEAR_PLAN_VIEWS.find((v) => v === param) ?? "quarter"}
      today={vnDate(now)}
      thisWeek={thisWeek}
      channels={channels.filter((c) => ids.has(c.id))}
      posts={posts.filter((p) => ids.has(p.channel.id) && p.status !== "cancelled")}
    />
  );
}
