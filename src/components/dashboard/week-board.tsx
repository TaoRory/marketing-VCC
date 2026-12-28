"use client";

import { CalendarDays, CircleCheck, ClipboardList, Megaphone, MessageSquareText, Timer, TriangleAlert } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PostCard, PostRow, PostRowHead } from "@/components/posts";
import { Button, Card, ChannelMark, EmptyState, ProgressToTarget, Select, StatCard, TableShell } from "@/components/ui";
import { vi } from "@/content/vi";
import type { DueState, PostView, WeekReport } from "@/domain/types";
import { needsCarefulReview } from "@/domain/workflow";
import { percent, periodLabel, targetRange } from "./format";
import { LinkButton } from "./link-button";
import { useUrlParams } from "./use-url-params";

const t = vi.dashboard;
const NOBODY = "none";
const PHONE_LIMIT = 5;

const quick = {
  overdue: { label: t.overdue, match: (p: PostView) => p.dueState === "overdue" },
  due: { label: t.due, match: (p: PostView) => p.dueState === "due" },
  review: { label: t.inReview, match: (p: PostView) => p.status === "in_review" },
  important: { label: vi.post.important, match: needsCarefulReview },
  unassigned: { label: t.unassigned, match: (p: PostView) => p.assignee === null },
};
type Quick = keyof typeof quick;

const rank = (state: DueState) => (state === "overdue" ? 0 : state === "due" ? 1 : 2);

/**
 * posts: bài hẹn trong tuần chưa đăng và chưa huỷ. Chỉ danh sách này đổi theo bộ lọc, số liệu kênh thì không.
 * published: phần bài đã đăng, nằm ngay dưới Cần xử lý và đứng trước tiến độ kênh trên điện thoại.
 */
export function WeekBoard({ posts, report, published: publishedSection }: {
  posts: PostView[]; report: WeekReport; published: ReactNode;
}) {
  const url = useUrlParams();
  const [expanded, setExpanded] = useState(false);
  const show = Object.hasOwn(quick, url.get("show")) ? (url.get("show") as Quick) : null;
  const channel = url.get("channel");
  const person = url.get("person");
  const filtered = Boolean(show || channel || person);

  const sorted = [...posts].sort((a, b) =>
    rank(a.dueState) - rank(b.dueState) || a.scheduledAt.getTime() - b.scheduledAt.getTime());
  const shown = sorted.filter(p =>
    (!show || quick[show].match(p)) &&
    (!channel || p.channel.id === channel) &&
    (!person || (p.assignee?.id ?? NOBODY) === person));

  const people = new Map(posts.flatMap(p => (p.assignee ? [[p.assignee.id, p.assignee.name]] : [])));
  const { planned, published, onTime, upcoming, due } = report.totals;
  const plan = `/plan?week=${report.weekStart}`;
  const list = (key: Quick) => `/?week=${report.weekStart}&show=${key}#pending`;
  const count = (key: Quick) => posts.filter(quick[key].match).length;
  const hasTarget = (row: WeekReport["channels"][number]) => row.target !== null && row.target.max > 0;
  const isIdle = (row: WeekReport["channels"][number]) => row.planned === 0 && row.actualInWeek === 0 && !hasTarget(row);
  const idle = report.channels.filter(isIdle);
  const clear = () => url.set({ show: "", channel: "", person: "" });

  return (
    <div className="grid gap-4">
      {/* Mỗi thẻ dẫn tới đúng danh sách đã đếm ra con số. */}
      <section aria-label={t.title} className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 xl:grid-cols-5">
        <StatCard label={t.planned} value={planned} hint={t.statPlanned} icon={CalendarDays} href={plan} />
        <StatCard label={t.published} value={published} hint={t.statPublished(planned - published)} icon={CircleCheck} href={`${plan}&status=published`} />
        <StatCard label={t.overdue} value={count("overdue")} hint={t.statOverdue} icon={TriangleAlert} href={list("overdue")} alarm={count("overdue") > 0} />
        <StatCard label={t.inReview} value={count("review")} hint={t.statReview} icon={MessageSquareText} href={list("review")} />
        <StatCard label={t.onTimeRate} value={percent(report.onTimeRate)} icon={Timer} href="#published" className="max-md:col-span-2"
          hint={report.onTimeRate === null ? t.statNoRate : t.onTimeOf(onTime, planned - upcoming - due)} />
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid min-w-0 gap-4">
          <Card id="pending" icon={ClipboardList}
            title={<>{t.needsAttention} <span className="font-normal text-muted">({vi.common.posts(shown.length)})</span></>}
            aside={posts.length > 0 && (
                <div className="flex w-full flex-wrap gap-2 md:w-auto">
                  <Select filter aria-label={vi.common.channel} value={channel} className="min-w-0 flex-1 md:w-44 md:flex-none"
                    onChange={e => url.set({ channel: e.target.value })}>
                    <option value="">{vi.common.allChannels}</option>
                    {report.channels.map(row => <option key={row.channel.id} value={row.channel.id}>{row.channel.name}</option>)}
                  </Select>
                  <Select filter aria-label={vi.common.assignee} value={person} className="min-w-0 flex-1 md:w-52 md:flex-none"
                    onChange={e => url.set({ person: e.target.value })}>
                    <option value="">{vi.common.allAssignees}</option>
                    <option value={NOBODY}>{vi.common.unassigned}</option>
                    {[...people].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </Select>
                  {filtered && <Button variant="ghost" onClick={clear}>{vi.common.clearFilters}</Button>}
                </div>
            )}>
            {posts.length > 0 && (
              <div role="group" aria-label={t.filters} className="flex flex-wrap gap-2">
                {(Object.keys(quick) as Quick[]).map(key => {
                  const active = show === key;
                  return (
                    <Button key={key} variant={active ? "primary" : "secondary"} aria-pressed={active}
                      onClick={() => url.set({ show: active ? "" : key })}>
                      {quick[key].label} <span className="font-bold">{count(key)}</span>
                    </Button>
                  );
                })}
              </div>
            )}

            {planned === 0 ? (
              <EmptyState title={t.empty}
                action={<LinkButton href={`/plan?week=${report.weekStart}`}>{t.viewPlan}</LinkButton>} />
            ) : posts.length === 0 ? (
              <EmptyState title={t.clear} />
            ) : shown.length === 0 ? (
              <EmptyState title={t.noMatch}
                action={<Button variant="secondary" onClick={clear}>{vi.common.clearFilters}</Button>} />
            ) : (
              <>
                <TableShell label={t.pending} wrapperClassName="hidden md:block" className="table-fixed">
                  <colgroup><col /><col className="w-40" /><col className="w-38" /><col className="w-39" /></colgroup>
                  <thead><PostRowHead /></thead>
                  <tbody>{shown.map((post, i) => <PostRow key={post.id} post={post} from={url.here} rank={i + 1} />)}</tbody>
                </TableShell>
                <div className="md:hidden">
                  <ul aria-label={t.pending} className="ui-list">
                    {(expanded ? shown : shown.slice(0, PHONE_LIMIT)).map((post, i) => (
                      <li key={post.id}><PostCard post={post} from={url.here} rank={i + 1} /></li>
                    ))}
                  </ul>
                  {!expanded && shown.length > PHONE_LIMIT && (
                    <Button variant="secondary" className="mt-3 w-full" onClick={() => setExpanded(true)}>
                      {t.showAll(shown.length)}
                    </Button>
                  )}
                </div>
              </>
            )}
          </Card>
          {publishedSection}
        </div>

        <Card id="by-channel" icon={Megaphone} title={t.byChannel} description={t.targetHint}>
          <ul className="grid gap-x-8 md:grid-cols-2 xl:grid-cols-1">
            {report.channels.filter(row => !isIdle(row)).map(row => {
              const active = channel === row.channel.id;
              return (
                <li key={row.channel.id} className="grid content-start gap-1.5 border-t border-line py-3 xl:first:border-t-0 xl:first:pt-0">
                  <div className="flex items-center justify-between gap-3">
                    <button type="button" aria-pressed={active}
                      onClick={() => url.set({ channel: active ? "" : row.channel.id })}
                      className={`ui-target -mx-2 min-w-0 rounded-ui px-2 text-left hover:bg-subtle ${active ? "bg-brand-soft text-brand underline underline-offset-4" : ""}`}>
                      <ChannelMark kind={row.channel.kind} label={row.channel.name} />
                    </button>
                    {row.overdue > 0 && (
                      <span className="shrink-0 text-meta font-semibold text-danger">{t.overdue}: {row.overdue}</span>
                    )}
                  </div>
                  <p className="text-meta text-muted">{row.planned > 0 ? t.weekPlan(row.published, row.planned) : t.noWeekPlan}</p>
                  {row.target && hasTarget(row) ? (
                    <ProgressToTarget actual={row.target.actual} min={row.target.min} max={row.target.max}
                      label={t.targetLine(periodLabel(row.target.period, report.weekStart), row.target.actual, targetRange(row.target.min, row.target.max))} />
                  ) : <p className="text-meta text-muted">{t.noTarget}</p>}
                </li>
              );
            })}
          </ul>
          {idle.length > 0 && (
            <p className="border-t border-line pt-3 text-meta text-muted">{t.idleChannels(idle.map(row => row.channel.name).join(", "))}</p>
          )}
        </Card>
      </div>
    </div>
  );
}
