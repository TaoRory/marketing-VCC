import { CalendarCheck, CalendarDays, CircleCheck, Timer, TriangleAlert } from "lucide-react";
import { percent, periodLabel, targetRange } from "@/components/dashboard/format";
import { NumberTable } from "@/components/dashboard/number-table";
import { fullDateTime, weekLabel } from "@/components/posts";
import { Badge, StatCard } from "@/components/ui";
import { vi } from "@/content/vi";
import type { ReportPostRow, WeekReport } from "@/domain/types";
import type { ClosedReport } from "@/server/reports";
import { PostRows } from "./post-rows";
import { MemberTable, PillarTable } from "./week-tables";

const t = vi.reports;
const d = vi.dashboard;

function targetText({ target }: WeekReport["channels"][number], weekStart: string) {
  if (!target || target.max === 0) return d.noTarget;
  return `${target.actual}/${targetRange(target.min, target.max)} ${periodLabel(target.period, weekStart)}`;
}

/** Thân báo cáo trên màn hình và bản in A4. closed = null là số liệu hiện tại, chưa chốt. */
export function ReportBody({ report, posts, closed }: {
  report: WeekReport; posts: ReportPostRow[]; closed: ClosedReport | null;
}) {
  const { totals } = report;
  const hasPosts = totals.planned > 0 || totals.actualInWeek > 0;
  return (
    <article className="print-report grid w-full gap-4">
      <header className="grid gap-2 print:border-b print:border-line print:pb-4">
        <p className="print-only font-bold">{vi.nav.brand}</p>
        <div className="flex flex-wrap items-center gap-3">
          <h1>{t.title} {weekLabel(report.weekStart)}</h1>
          <Badge tone={closed ? "success" : "warning"}>{closed ? t.closed : t.open}</Badge>
        </div>
        {closed ? (
          <p className="text-muted">
            {t.closedAt}: {fullDateTime(closed.closedAt)}
            {closed.closedBy && <>. {t.closedBy}: {closed.closedBy.name}</>}
          </p>
        ) : (
          <>
            <p className="text-muted">{t.generatedAt}: {fullDateTime(new Date(report.generatedAt))}</p>
            <p className="rounded-ui bg-warning-soft px-3 py-2 text-warning">{t.openHint}</p>
          </>
        )}
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-5 print:grid-cols-5 print:gap-3">
        <StatCard label={d.planned} value={totals.planned} hint={d.statPlanned} icon={CalendarDays} />
        <StatCard label={d.published} value={totals.published} hint={d.statPublished(totals.planned - totals.published)} icon={CircleCheck} />
        <StatCard label={d.overdue} value={totals.overdue} hint={d.statOverdue} icon={TriangleAlert} alarm={totals.overdue > 0} />
        <StatCard label={d.actualInWeek} value={totals.actualInWeek} hint={d.actualHint} icon={CalendarCheck} />
        <StatCard label={d.onTimeRate} value={percent(report.onTimeRate)} icon={Timer} className="max-md:col-span-2 print:col-span-1"
          hint={report.onTimeRate === null ? d.statNoRate : d.onTimeOf(totals.onTime, totals.planned - totals.upcoming - totals.due)} />
      </div>
      {totals.planned === 0 && <p>{d.empty}</p>}

      <section className="ui-card grid min-w-0 gap-3 p-4 md:p-6">
        <h2>{d.byChannel}</h2>
        <NumberTable label={d.byChannel} nameLabel={vi.common.channel}
          columns={[d.planned, d.published, d.onTime, d.late, d.overdue, d.actualInWeek, t.actualTarget]}
          rows={report.channels.map(row => ({
            key: row.channel.id,
            name: row.channel.name,
            cells: [row.planned, row.published, row.onTime, row.late, row.overdue, row.actualInWeek, targetText(row, report.weekStart)],
          }))}
          total={{
            key: "total", name: vi.common.total,
            cells: [totals.planned, totals.published, totals.onTime, totals.late, totals.overdue, totals.actualInWeek, ""],
          }} />
        <div className="grid gap-0.5 text-meta text-muted">
          <p>{d.published}: {d.publishedHint}</p>
          <p>{d.actualInWeek}: {d.actualHint}</p>
          <p>{d.onTimeRate}: {d.onTimeHint}</p>
        </div>
      </section>

      {report.members.length > 0 && (
        <section className="ui-card grid min-w-0 gap-3 p-4 md:p-6">
          <h2>{d.byMember}</h2>
          <MemberTable report={report} />
        </section>
      )}
      <section className="ui-card keep-together grid min-w-0 gap-3 p-4 md:p-6">
        <h2>{d.byPillar}</h2>
        <PillarTable report={report} />
      </section>

      {(posts.length > 0 || hasPosts) && (
        <section className="ui-card grid min-w-0 gap-3 p-4 md:p-6">
          <h2>{t.posts}</h2>
          {posts.length > 0
            ? <PostRows rows={posts} label={t.posts} from={`/reports/${report.weekStart}`} />
            : <p className="text-muted">{t.postsNotSaved}</p>}
        </section>
      )}

      {closed && (["highlights", "issues", "nextWeek"] as const).map(key => (
        <section key={key} className="ui-card grid gap-1.5 p-4 md:p-6">
          <h2>{t[key]}</h2>
          <p className={`max-w-prose whitespace-pre-wrap wrap-anywhere ${closed[key] ? "" : "text-muted"}`}>
            {closed[key] ?? t.noNotes}
          </p>
        </section>
      ))}
    </article>
  );
}
