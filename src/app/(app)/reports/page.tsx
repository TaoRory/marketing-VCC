import type { Metadata } from "next";
import { Archive } from "lucide-react";
import Link from "next/link";
import { percent } from "@/components/dashboard/format";
import { LinkButton } from "@/components/dashboard/link-button";
import { WeekNav, fullDateTime, weekLabel } from "@/components/posts";
import { CloseWeekButton } from "@/components/reports/week-actions";
import { Badge, Card, EmptyState, PageHeader, TableShell } from "@/components/ui";
import { vi } from "@/content/vi";
import { normalizeWeek, weekRange, weekStartOf } from "@/domain/week";
import { getClosedReport, listClosedReports } from "@/server/reports";
import { requireActor } from "@/server/session";

const t = vi.reports;
const d = vi.dashboard;
export const metadata: Metadata = { title: `${t.title} | ${vi.nav.brand}` };

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const actor = await requireActor();
  const now = new Date();
  const { week: param } = await searchParams;
  const week = normalizeWeek(typeof param === "string" ? param : null, now);
  const [closed, reports] = await Promise.all([getClosedReport(week), listClosedReports()]);
  const canClose = actor.role === "admin" && !closed && week <= weekStartOf(now);
  const link = "font-semibold underline underline-offset-4";

  return (
    <div className="grid gap-section">
      <PageHeader title={t.title} description={t.description}>
        <Badge tone={closed ? "success" : "warning"}>{closed ? t.closed : t.open}</Badge>
        <WeekNav week={week} hrefFor={w => `/reports?week=${w}`} />
        <LinkButton href={`/reports/${week}`}>{t.view}</LinkButton>
        {canClose && <CloseWeekButton key={week} week={week} ended={now >= weekRange(week).to} />}
      </PageHeader>

      <Card id="archive" icon={Archive} title={t.archive}>
        {reports.length === 0 ? (
          <EmptyState title={t.empty} />
        ) : (
          <>
            <TableShell label={t.archive} wrapperClassName="hidden md:block">
              <thead>
                <tr>
                  <th scope="col">{vi.common.week}</th>
                  <th scope="col" className="hidden xl:table-cell">{t.closedAt}</th>
                  <th scope="col" className="text-right">{d.ratio}</th>
                  <th scope="col" className="text-right">{d.overdue}</th>
                  <th scope="col" className="text-right">{d.onTimeRate}</th>
                  <th scope="col" className="hidden xl:table-cell"><span className="sr-only">{vi.common.actions}</span></th>
                </tr>
              </thead>
              <tbody>
                {reports.map(({ weekStart, closedAt, report }) => (
                  <tr key={weekStart}>
                    <td>
                      <Link href={`/reports/${weekStart}`} className={link}>{weekLabel(weekStart)}</Link>
                      <span className="block text-meta text-muted xl:hidden">{t.closedAt}: {fullDateTime(closedAt)}</span>
                    </td>
                    <td className="hidden xl:table-cell">{fullDateTime(closedAt)}</td>
                    <td className="text-right">{report.totals.published}/{report.totals.planned}</td>
                    <td className="text-right">{report.totals.overdue}</td>
                    <td className="text-right">{percent(report.onTimeRate)}</td>
                    <td className="hidden text-right xl:table-cell">
                      <LinkButton variant="ghost" href={`/reports/${weekStart}`}>
                        {t.view}<span className="sr-only">{weekLabel(weekStart)}</span>
                      </LinkButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </TableShell>
            <ul className="ui-list md:hidden">
              {reports.map(({ weekStart, closedAt, report }) => (
                <li key={weekStart} className="grid gap-1 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link href={`/reports/${weekStart}`} className={`${link} ui-target inline-flex items-center`}>{weekLabel(weekStart)}</Link>
                    <Badge tone="success">{t.closed}</Badge>
                  </div>
                  <p className="text-meta text-muted">{t.closedAt}: {fullDateTime(closedAt)}</p>
                  <p>
                    {d.progress(report.totals.published, report.totals.planned)}. {d.overdue}: {report.totals.overdue}.{" "}
                    {d.onTimeRate}: {percent(report.onTimeRate)}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}
