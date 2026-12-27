import type { Metadata } from "next";
import { CircleCheck, Layers, Users } from "lucide-react";
import Link from "next/link";
import { percent } from "@/components/dashboard/format";
import { LinkButton } from "@/components/dashboard/link-button";
import { WeekBoard } from "@/components/dashboard/week-board";
import { WeekNav, weekLabel } from "@/components/posts";
import { PostRows } from "@/components/reports/post-rows";
import { CloseWeekButton } from "@/components/reports/week-actions";
import { MemberTable, PillarTable } from "@/components/reports/week-tables";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { vi } from "@/content/vi";
import { POST_STATUSES, type PostView } from "@/domain/types";
import { normalizeWeek, weekRange, weekStartOf } from "@/domain/week";
import { listPosts } from "@/server/posts";
import { getClosedReport, getWeekSnapshot } from "@/server/reports";
import { requireActor } from "@/server/session";

const t = vi.dashboard;
export const metadata: Metadata = { title: `${t.title} | ${vi.nav.brand}` };

const isOpen = (p: Pick<PostView, "status">) => p.status !== "published" && p.status !== "cancelled";
/** Bảng ở trình duyệt không cần nội dung và tư liệu của từng bài. */
const light = (p: PostView): PostView => ({ ...p, brief: null, caption: null, media: [] });

export default async function DashboardPage({ searchParams }: PageProps<"/">) {
  const actor = await requireActor();
  const now = new Date();
  const current = weekStartOf(now);
  const { week: param } = await searchParams;
  const week = normalizeWeek(typeof param === "string" ? param : null, now);
  const range = weekRange(week);

  const [{ report, posts: rows }, posts, closed, earlier] = await Promise.all([
    getWeekSnapshot(week, now),
    listPosts(range),
    getClosedReport(week),
    // Đang xem tuần này thì nhắc cả bài quá hạn của các tuần trước, để không bài nào bị quên.
    week === current ? listPosts({ to: range.from, status: POST_STATUSES.filter(status => isOpen({ status })) }) : [],
  ]);

  const earlierWeeks = new Map<string, number>();
  for (const p of earlier) {
    const start = weekStartOf(p.scheduledAt);
    earlierWeeks.set(start, (earlierWeeks.get(start) ?? 0) + 1);
  }

  const published = rows.filter(row => row.status === "published");
  const ended = now >= range.to;
  const closeButton = (className: string) => actor.role === "admin" && !closed && week <= current && (
    <CloseWeekButton week={week} ended={ended} className={className} />
  );

  const publishedSection = (
    <Card id="published" icon={CircleCheck} title={t.publishedPosts}
      aside={<p>{t.actualInWeek}: <strong className="font-semibold">{report.totals.actualInWeek}</strong></p>}>
      {published.length > 0
        ? <PostRows rows={published} label={t.publishedPosts} from={`/?week=${week}`} />
        : <EmptyState title={t.noPublished} />}
      <div className="grid gap-1 border-t border-line pt-3 text-meta text-muted">
        <p>{t.actualInWeek}: {t.actualHint}</p>
        <p>{t.onTimeRate} ({percent(report.onTimeRate)}): {t.onTimeHint}</p>
      </div>
    </Card>
  );

  return (
    <div className="grid gap-4">
      <div className="grid gap-4">
        <PageHeader title={t.title} description={t.description}>
          <WeekNav week={week} hrefFor={w => `/?week=${w}`} />
          <LinkButton href={`/plan?week=${week}`}>{t.viewPlan}</LinkButton>
          {closed && <LinkButton href={`/reports/${week}`}>{vi.reports.view}</LinkButton>}
          {closeButton("hidden! md:inline-flex!")}
        </PageHeader>
        {closed && <p className="text-muted">{t.closedHint}</p>}
        {earlier.length > 0 && (
          <p className="flex flex-wrap gap-x-3 gap-y-1 rounded-ui bg-danger-soft px-3 py-2 text-danger">
            <strong className="font-semibold">{t.earlierOverdue(earlier.length)}</strong>
            {[...earlierWeeks].map(([start, count]) => (
              <Link key={start} href={`/?week=${start}&show=overdue`} className="font-semibold max-md:inline-flex max-md:min-h-11 max-md:items-center underline underline-offset-4">
                {t.earlierWeek(weekLabel(start), count)}
              </Link>
            ))}
          </p>
        )}
        <WeekBoard posts={posts.filter(isOpen).map(light)} report={report} published={publishedSection} />
      </div>

      {report.totals.planned > 0 && (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Card id="by-member" icon={Users} title={t.byMember}><MemberTable report={report} /></Card>
          <Card id="by-pillar" icon={Layers} title={t.byPillar}><PillarTable report={report} /></Card>
        </div>
      )}

      {closeButton("w-full md:hidden!")}
    </div>
  );
}
