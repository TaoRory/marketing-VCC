import { CalendarCheck2, CalendarClock, CalendarDays, Lightbulb } from "lucide-react";
import Link from "next/link";
import { LinkButton } from "@/components/dashboard/link-button";
import { Badge, Card, ChannelMark, PageHeader, StatCard, StatusBadge } from "@/components/ui";
import { vi } from "@/content/vi";
import type { ChannelView, PostView } from "@/domain/types";
import { addDays, vnDate, vnTime } from "@/domain/week";
import type { YearPlan } from "@/domain/year-plan";
import { dayMonth, fullDate, weekLabel, weekdayName } from "./format";
import { ImportantBadge, PostTitle, importantTint } from "./post-card";

const t = vi.yearPlan;
export const YEAR_PLAN_VIEWS = ["quarter", "month", "week"] as const;
type View = (typeof YEAR_PLAN_VIEWS)[number];
const viewLabel: Record<View, string> = { quarter: t.byQuarter, month: t.byMonth, week: t.byWeek };
const hrefOf = (view: View) => (view === "quarter" ? "/year-plan" : `/year-plan?view=${view}`);

export type YearPlanViewProps = {
  plan: YearPlan;
  view: View;
  today: string;
  /** Thứ Hai của tuần hiện tại. */
  thisWeek: string;
  /** Các kênh có trong kế hoạch. */
  channels: ChannelView[];
  /** Bài chưa hủy của các kênh đó, tăng dần theo giờ hẹn. */
  posts: PostView[];
};

export function YearPlanView({ plan, view, today, thisWeek, channels, posts }: YearPlanViewProps) {
  // Giữ thứ tự kênh trong kế hoạch; kênh không còn trong Cài đặt thì bỏ qua.
  const columns = plan.channels.flatMap((c) => {
    const channel = channels.find((x) => x.id === c.id);
    return channel ? [{ ...c, channel }] : [];
  });
  const inWeek = (start: string) => posts.filter((p) => {
    const day = vnDate(p.scheduledAt);
    return day >= start && day < addDays(start, 7);
  });
  const inYear = posts.filter((p) => vnDate(p.scheduledAt).startsWith(`${plan.year}-`));
  const topicCount = plan.months.reduce((n, m) => n + Object.values(m.topics).reduce((a, x) => a + x.length, 0), 0);
  const weekStat = (label: string, start: string, icon: typeof CalendarDays) => {
    const list = inWeek(start);
    return (
      <StatCard label={`${label} (${dayMonth(start)}–${dayMonth(addDays(start, 6))})`} value={list.length} icon={icon}
        hint={list.length ? t.postsPublished(list.filter((p) => p.status === "published").length) : t.noPosts} href={`/plan?week=${start}`} />
    );
  };

  return (
    <div className="grid gap-section">
      <PageHeader title={t.title(plan.year)} description={t.description}>
        <nav aria-label={t.views} className="no-print inline-flex flex-wrap rounded-ui border border-line bg-subtle max-md:w-full">
          {YEAR_PLAN_VIEWS.map((v) => (
            <Link key={v} href={hrefOf(v)} aria-current={v === view ? "page" : undefined}
              className={`ui-target flex items-center justify-center rounded-[0.4375rem] px-3 whitespace-nowrap max-md:flex-1 max-md:px-1 ${v === view
                ? "bg-brand font-semibold text-on-brand" : "font-medium text-muted hover:text-ink"}`}>
              {viewLabel[v]}
            </Link>
          ))}
        </nav>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {weekStat(vi.common.thisWeek, thisWeek, CalendarCheck2)}
        {weekStat(vi.common.nextWeek, addDays(thisWeek, 7), CalendarClock)}
        <StatCard label={t.yearPosts} value={inYear.length} icon={CalendarDays}
          hint={inYear.length ? t.yearPostsHint(dayMonth(vnDate(inYear[0].scheduledAt)), fullDate(vnDate(inYear.at(-1)!.scheduledAt))) : t.noPosts} />
        <StatCard label={t.yearTopics} value={topicCount} hint={t.yearTopicsHint} icon={Lightbulb} href={hrefOf("month")} />
      </div>

      {view === "quarter" && (
        <>
          <section className="ui-card grid gap-4 p-4 md:grid-cols-2 md:gap-8 md:p-6">
            {columns.map(({ id, channel, role, rhythm }) => (
              <div key={id} className="grid content-start gap-1">
                <h2 className="text-body"><ChannelMark kind={channel.kind} label={channel.name} className="font-semibold!" /></h2>
                <p>{role}</p>
                <p className="text-meta text-muted">{rhythm}</p>
              </div>
            ))}
          </section>
          {plan.quarters.map((q) => (
            <Card key={q.quarter} id={`quarter-${q.quarter}`} title={`${t.quarter(q.quarter)}. ${q.theme}`}
              description={<span className="block max-w-prose text-body text-ink">{q.goal}</span>}>
              <div className="grid gap-x-8 gap-y-5 border-t border-line pt-4 md:grid-cols-2 xl:grid-cols-4">
                <div className="grid content-start gap-2">
                  <h3 className="font-semibold">{t.monthTheme}</h3>
                  <ul className="grid gap-2">
                    {plan.months.filter((m) => Math.ceil(m.month / 3) === q.quarter).map((m) => (
                      <li key={m.month}>
                        <Link href={`${hrefOf("month")}#month-${m.month}`} className="group block max-md:py-1.5">
                          <span className="block text-meta text-muted">{t.month(m.month)}</span>
                          <span className="font-medium text-brand underline-offset-4 group-hover:underline">{m.theme}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
                {columns.map(({ id, channel }) => (
                  <div key={id} className="grid content-start gap-2">
                    <h3><ChannelMark kind={channel.kind} label={channel.name} className="font-semibold!" /></h3>
                    <ul className="grid list-disc gap-2 pl-4 marker:text-muted">
                      {q.topics[id].map((topic) => <li key={topic}>{topic}</li>)}
                    </ul>
                  </div>
                ))}
                <div className="grid content-start gap-2">
                  <h3 className="font-semibold">{t.milestones}</h3>
                  <ul className="grid gap-2">
                    {q.milestones.map((m) => (
                      <li key={m.when + m.what}>
                        <span className="flex flex-wrap items-center gap-x-2 text-meta text-muted">
                          {m.when}{m.unconfirmed && <Badge tone="warning">{t.unconfirmed}</Badge>}
                        </span>
                        {m.what}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
          ))}
        </>
      )}

      {view === "month" && (
        <>
          <nav aria-label={t.months} className="no-print grid grid-cols-4 gap-2 md:grid-cols-6 xl:grid-cols-12">
            {plan.months.map((m) => (
              <a key={m.month} href={`#month-${m.month}`}
                className="ui-target flex items-center justify-center rounded-ui border border-line bg-surface font-medium whitespace-nowrap hover:border-brand hover:bg-brand-soft">
                {t.month(m.month)}
              </a>
            ))}
          </nav>
          {plan.months.map((m) => {
            const prefix = `${plan.year}-${String(m.month).padStart(2, "0")}-`;
            const count = inYear.filter((p) => vnDate(p.scheduledAt).startsWith(prefix)).length;
            return (
              <Card key={m.month} id={`month-${m.month}`} title={`${t.month(m.month)}. ${m.theme}`}
                description={<span className="block max-w-prose text-body text-ink">{m.goal}</span>}
                aside={count ? <Badge tone="success">{t.scheduled(count)}</Badge> : <Badge>{t.proposed}</Badge>}>
                <div className="grid gap-x-8 gap-y-6 border-t border-line pt-4 md:grid-cols-2">
                  {columns.map(({ id, channel }) => (
                    <div key={id} className="grid content-start gap-1">
                      <h3><ChannelMark kind={channel.kind} label={channel.name} className="font-semibold!" /></h3>
                      <ol className="divide-y divide-line">
                        {m.topics[id].map((topic) => (
                          <li key={topic.title} className="keep-together grid gap-1 py-3">
                            <p className="font-semibold">{topic.title}</p>
                            <p className="text-muted">{topic.angle}</p>
                            <p><Badge>{vi.pillar[topic.pillar]}</Badge></p>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </>
      )}

      {view === "week" && plan.weeks.map((w) => {
        const list = inWeek(w.start);
        const current = today >= w.start && today < addDays(w.start, 7);
        return (
          <Card key={w.start} id={`week-${w.start}`} title={w.theme}
            description={<span className="flex flex-wrap items-center gap-2 text-body text-ink">
              {weekLabel(w.start)}
              {current && <Badge tone="brand">{vi.common.thisWeek}</Badge>}
              {w.start === addDays(thisWeek, 7) && <Badge tone="brand">{vi.common.nextWeek}</Badge>}
            </span>}
            aside={<LinkButton href={`/plan?week=${w.start}`} className="no-print">{t.openWeek}</LinkButton>}>
            <div className="grid gap-x-8 gap-y-6 border-t border-line pt-4 md:grid-cols-2">
              {columns.map(({ id, channel }) => {
                const own = list.filter((p) => p.channel.id === id);
                return (
                  <div key={id} className="grid content-start gap-1">
                    <h3><ChannelMark kind={channel.kind} label={channel.name} className="font-semibold!" /></h3>
                    {own.length === 0 && <p className="py-3 text-muted">{t.noPosts}</p>}
                    <ul className="divide-y divide-line">
                      {own.map((p) => <WeekPost key={p.id} post={p} />)}
                    </ul>
                  </div>
                );
              })}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

/** Dòng "Góc nhìn: …" đầu phần yêu cầu của bài, nếu người soạn có ghi. */
const angleOf = (brief: string | null) => /^Góc nhìn:\s*(.+)$/m.exec(brief ?? "")?.[1];

function WeekPost({ post }: { post: PostView }) {
  const day = vnDate(post.scheduledAt);
  const angle = angleOf(post.brief);
  return (
    <li className={`keep-together grid gap-1 py-3 ${post.important ? "px-3" : ""} ${importantTint(post)}`}>
      <p className="text-meta text-muted">{weekdayName(day)} {dayMonth(day)}, {vnTime(post.scheduledAt)}</p>
      <PostTitle post={post} from={hrefOf("week")} className="[&>span]:line-clamp-none!" />
      {angle && <p className="text-muted">{angle}</p>}
      <p className="flex flex-wrap gap-1">
        <ImportantBadge post={post} />
        <StatusBadge status={post.status} label={vi.status[post.status]} />
        <Badge>{vi.pillar[post.pillar]}</Badge>
      </p>
    </li>
  );
}
