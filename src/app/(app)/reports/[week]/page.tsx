import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LinkButton } from "@/components/dashboard/link-button";
import { WeekNav, weekLabel } from "@/components/posts";
import { ReportBody } from "@/components/reports/report-body";
import { CloseWeekButton, PrintButton, UpdateReportButton } from "@/components/reports/week-actions";
import { EmptyState } from "@/components/ui";
import { vi } from "@/content/vi";
import { isYmd, weekRange, weekStartOf, weekStartOfYmd } from "@/domain/week";
import { getClosedReport, getWeekSnapshot } from "@/server/reports";
import { requireActor } from "@/server/session";

const t = vi.reports;

export async function generateMetadata({ params }: PageProps<"/reports/[week]">): Promise<Metadata> {
  const { week } = await params;
  return { title: `${t.title}${isYmd(week) ? ` ${weekLabel(weekStartOfYmd(week))}` : ""} | ${vi.nav.brand}` };
}

export default async function ReportPage({ params }: PageProps<"/reports/[week]">) {
  const actor = await requireActor();
  const { week } = await params;
  if (!isYmd(week)) {
    return (
      <div className="grid gap-2">
        <h1>{t.title}</h1>
        <EmptyState title={t.invalidWeek} action={<LinkButton href="/reports">{vi.common.chooseWeek}</LinkButton>} />
      </div>
    );
  }
  const monday = weekStartOfYmd(week);
  if (monday !== week) redirect(`/reports/${monday}`);

  const now = new Date();
  const closed = await getClosedReport(week);
  // Tuần đã chốt chỉ dùng bản chụp, không trộn với số liệu hiện tại.
  const { report, posts } = closed ?? (await getWeekSnapshot(week, now));
  const admin = actor.role === "admin";

  return (
    <div className="grid gap-6">
      <div className="no-print flex flex-wrap items-center gap-3">
        <LinkButton variant="ghost" href={`/reports?week=${week}`}>{vi.common.back}</LinkButton>
        <WeekNav week={week} hrefFor={w => `/reports/${w}`} />
        <div className="flex flex-wrap gap-2 md:ml-auto">
          <PrintButton />
          <a href={`/api/reports/${week}/csv`} download
            className="ui-target inline-flex items-center rounded-ui border border-brand bg-surface px-3 py-1.5 font-semibold text-brand hover:bg-brand-soft">
            {t.csv}
          </a>
          {admin && closed && <UpdateReportButton key={`update-${closed.closedAt.toISOString()}`} week={week} closedAt={closed.closedAt.toISOString()} notes={{ highlights: closed.highlights, issues: closed.issues, nextWeek: closed.nextWeek }} />}
          {admin && !closed && week <= weekStartOf(now) && (
            <CloseWeekButton key={`close-${week}`} week={week} ended={now >= weekRange(week).to} />
          )}
        </div>
      </div>
      <ReportBody report={report} posts={posts} closed={closed} />
    </div>
  );
}
