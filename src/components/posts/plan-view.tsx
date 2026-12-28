"use client";

import { CalendarClock, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  Button, ChannelMark, Checkbox, DueBadge, IconButton, PageHeader, SegmentedControl, Select, StatusBadge, TableShell,
} from "@/components/ui";
import { vi } from "@/content/vi";
import { POST_STATUSES, type Actor, type AssetView, type ChannelView, type MemberView, type PostView } from "@/domain/types";
import { addDays, vnDate, vnTime, weekStartOfYmd } from "@/domain/week";
import { canEdit } from "@/domain/workflow";
import { CreatePostSheet } from "./create-post-sheet";
import { EditPostSheet } from "./edit-post-sheet";
import { FilterFields, useUrlFilters } from "./filters";
import { buildQuery, dayMonth, fullDate, weekdayName } from "./format";
import { BulkAssignBar } from "./bulk-assign-bar";
import { AssigneeName, ImportantBadge, PostBadges, PostTitle, importantTint } from "./post-card";
import { useToast } from "./toast-provider";
import { WeekNav } from "./week-nav";

/** Người phụ trách trên URL: id thành viên hoặc "none" (chưa giao). */
export const UNASSIGNED = "none";
export type PlanParams = { view?: "channel"; channel?: string; person?: string; status?: string; cancelled?: string };

export type PlanViewProps = {
  actor: Actor;
  /** Thứ Hai của tuần đang xem. */
  week: string;
  today: string;
  params: PlanParams;
  /** Bài đã lọc của tuần, tăng dần theo giờ hẹn. */
  posts: PostView[];
  /** Kênh đang hoạt động, dùng để tạo bài. */
  channels: ChannelView[];
  /** Kênh hiện trong bộ lọc và bảng theo kênh, gồm cả kênh đã tắt mà tuần này còn bài. */
  shownChannels: ChannelView[];
  members: MemberView[];
};

export function PlanView({ actor, week, today, params, posts, channels, shownChannels, members }: PlanViewProps) {
  const admin = actor.role === "admin";
  const router = useRouter();
  const toast = useToast();
  const urlParams = { week, ...params };
  const filters = useUrlFilters("/plan", urlParams);
  const change = (patch: PlanParams) => filters.set(patch);
  const from = buildQuery("/plan", urlParams);
  const days = Array.from({ length: 7 }, (_, i) => addDays(week, i));
  const byDay = new Map(days.map((d) => [d, posts.filter((p) => vnDate(p.scheduledAt) === d)]));

  const [creating, setCreating] = useState<{ date: string; channelId?: string } | null>(null);
  const [assets, setAssets] = useState<AssetView[]>([]);
  const [editing, setEditing] = useState<PostView | null>(null);
  /** Chế độ giao nhiều bài: id đã chọn; null = đang tắt. */
  const [bulk, setBulk] = useState<ReadonlySet<string> | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const assignable = posts.filter((p) => canEdit(actor, p).fields.includes("assigneeId"));
  const pick = (id: string, on: boolean) => setBulk((old) => {
    const next = new Set(old);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  });
  const openCreate = (date: string, channelId?: string) => {
    setAssets([]);
    setCreating({ date, channelId });
  };
  const defaultDay = today >= week && today <= days[6] ? today : week;
  const active = [params.channel, params.person, params.status, params.cancelled].filter(Boolean).length;
  const rows = params.channel ? shownChannels.filter((c) => c.id === params.channel) : shownChannels;

  const editButton = (post: PostView) =>
    !assignable.includes(post) ? null : bulk ? (
      <Checkbox hideLabel label={vi.plan.bulkSelect(post.title)} checked={bulk.has(post.id)} disabled={bulkBusy} className="-my-1.5"
        onChange={(e) => pick(post.id, e.target.checked)} />
    ) : (
      <IconButton label={vi.plan.quickEditFor(post.title)} onClick={() => setEditing(post)} className="-my-1.5">
        <CalendarClock aria-hidden />
      </IconButton>
    );
  const addButton = (day: string, channel?: ChannelView) =>
    admin && !bulk && (!channel || channel.active) && (
      <IconButton onClick={() => openCreate(day, channel?.id)} className="justify-self-start"
        label={channel ? vi.plan.createFor(channel.name, dayMonth(day)) : vi.plan.createOn(dayMonth(day))}>
        <Plus aria-hidden />
      </IconButton>
    );
  const dayHeading = (day: string) => (
    <>
      <span className="font-semibold">{weekdayName(day)}</span> <span>{dayMonth(day)}</span>
    </>
  );
  const todayMark = <span className="rounded bg-brand px-1.5 text-meta font-semibold text-on-brand">{vi.common.today}</span>;

  return (
    <div className="grid gap-4">
      <PageHeader title={vi.plan.title} description={vi.plan.description}>
        <WeekNav week={week} hrefFor={(w) => buildQuery("/plan", { ...urlParams, week: w })} />
        {admin && (
          <>
            <Button variant="secondary" aria-pressed={bulk !== null} disabled={bulkBusy} onClick={() => setBulk(bulk ? null : new Set())}>
              {bulk ? vi.plan.bulkClose : vi.plan.bulk}
            </Button>
            {!bulk && <Button variant="secondary" onClick={() => openCreate(defaultDay)}><Plus size={18} aria-hidden />{vi.common.createPost}</Button>}
          </>
        )}
      </PageHeader>

      <div className="flex flex-wrap items-center gap-2">
        <SegmentedControl label={vi.plan.view} className="max-md:w-full max-md:*:flex-1" value={params.view ?? "day"}
          options={[{ value: "day", label: vi.plan.byDay }, { value: "channel", label: vi.plan.byChannel }]}
          onChange={(view) => change({ view: view === "channel" ? view : undefined })} />
        <Select filter aria-label={vi.common.channel} className="w-auto! min-w-0 flex-1 md:max-w-52" value={params.channel ?? ""}
          onChange={(e) => change({ channel: e.target.value || undefined })}>
          <option value="">{vi.common.allChannels}</option>
          {shownChannels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <FilterFields active={active - (params.channel ? 1 : 0)}
          onClear={() => change({ channel: undefined, person: undefined, status: undefined, cancelled: undefined })}>
          {() => (
            <>
              <Select filter aria-label={vi.common.assignee} className="md:w-52!" value={params.person ?? ""}
                onChange={(e) => change({ person: e.target.value || undefined })}>
                <option value="">{vi.common.allAssignees}</option>
                <option value={UNASSIGNED}>{vi.common.unassigned}</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
              <Select filter aria-label={vi.common.status} className="md:w-44!" value={params.status ?? ""}
                onChange={(e) => change({ status: e.target.value || undefined })}>
                <option value="">{vi.common.allStatuses}</option>
                {POST_STATUSES.map((s) => <option key={s} value={s}>{vi.status[s]}</option>)}
              </Select>
              <Checkbox label={vi.plan.showCancelled} checked={params.cancelled === "1"}
                onChange={(e) => change({ cancelled: e.target.checked ? "1" : undefined })} />
            </>
          )}
        </FilterFields>
      </div>

      {posts.length === 0 && <p role="status" className="text-muted">{active ? vi.plan.noMatch : vi.plan.empty}</p>}
      {filters.pending && <span role="status" className="sr-only">{vi.common.loading}</span>}

      <div aria-busy={filters.pending} className={filters.pending ? "opacity-60" : undefined}>
        {params.view !== "channel" ? (
          <>
            {/* Lịch 7 cột */}
            <ol className="hidden grid-cols-7 divide-x divide-line ui-card xl:grid!">
              {days.map((day) => (
                <li key={day} className="min-w-0">
                  <div className={`flex min-h-15 items-start justify-between gap-1 border-b border-line px-2 py-2 ${day === today ? "bg-brand-soft" : ""}`}>
                    <h2 className="grid text-body font-normal!">
                      <span className="font-semibold">{weekdayName(day)}</span>
                      <span className="flex flex-wrap items-center gap-x-1.5">{dayMonth(day)}{day === today && todayMark}</span>
                      <span className="text-meta text-muted">{vi.common.posts(byDay.get(day)!.length)}</span>
                    </h2>
                    {addButton(day)}
                  </div>
                  <ul className="divide-y divide-line">
                    {byDay.get(day)!.map((p) => (
                      <li key={p.id} className={`grid gap-1 px-2 py-3 ${importantTint(p)}`}>
                        <div className="flex items-center justify-between">
                          <span className="font-bold">{vnTime(p.scheduledAt)}</span>
                          {editButton(p)}
                        </div>
                        <ChannelMark kind={p.channel.kind} label={p.channel.name} className="text-meta" />
                        <PostTitle post={p} from={from} className="[&>span]:line-clamp-3!" />
                        <span className="text-meta"><AssigneeName post={p} avatar={false} /></span>
                        <PostBadges post={p} due={p.dueState === "due" || p.dueState === "overdue"} />
                      </li>
                    ))}
                    {byDay.get(day)!.length === 0 && <li className="px-2 py-3 text-muted">{vi.plan.emptyDay}</li>}
                  </ul>
                </li>
              ))}
            </ol>

            {/* Máy tính bảng và điện thoại: danh sách theo ngày */}
            <div className="grid gap-4 xl:hidden">
              <nav aria-label={vi.plan.days} className="hidden grid-cols-7 gap-1 md:grid">
                {days.map((day) => (
                  <a key={day} href={`#day-${day}`}
                    className={`ui-target grid rounded-ui border px-2 py-1.5 text-center hover:bg-subtle ${day === today ? "border-brand bg-brand-soft" : "border-line bg-surface"}`}>
                    <span className="font-semibold">{weekdayName(day)}</span>
                    <span>{dayMonth(day)}</span>
                    <span className="text-meta text-muted">{vi.common.posts(byDay.get(day)!.length)}</span>
                  </a>
                ))}
              </nav>
              {days.map((day) => (
                <section key={day} id={`day-${day}`} aria-labelledby={`day-${day}-title`} className="ui-card scroll-mt-20! px-4">
                  <div className="flex items-center justify-between gap-2 border-b border-line">
                    <h2 id={`day-${day}-title`} className="flex min-h-11 flex-wrap items-center gap-x-2 text-body font-normal!">
                      {dayHeading(day)}{day === today && todayMark}
                      <span className="text-meta text-muted">{vi.common.posts(byDay.get(day)!.length)}</span>
                    </h2>
                    {addButton(day)}
                  </div>
                  {byDay.get(day)!.length === 0 && <p className="py-3 text-muted">{vi.plan.emptyDay}</p>}
                  <ul className="divide-y divide-line">
                    {byDay.get(day)!.map((p) => (
                      <AgendaItem key={p.id} post={p} lead={vnTime(p.scheduledAt)} from={from} channel action={editButton(p)} />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        ) : (
          <>
            {/* Ma trận kênh × ngày */}
            <TableShell label={`${vi.plan.byChannel}, ${fullDate(week)}`} wrapperClassName="hidden xl:block" className="table-fixed">
              <thead>
                <tr>
                  <th scope="col" className="w-[11.4rem]">{vi.common.channel}</th>
                  {days.map((day) => (
                    <th key={day} scope="col" className={day === today ? "bg-brand-soft text-brand" : ""}>
                      <span className="block">{weekdayName(day)}</span>{dayMonth(day)}{day === today && <span className="sr-only"> {vi.common.today}</span>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <th scope="row" className="align-top!"><ChannelMark kind={c.kind} label={c.name} className="wrap-anywhere" /></th>
                    {days.map((day) => (
                      <td key={day} className="border-l border-line px-2! align-top!">
                        <div className="grid gap-3">
                          {byDay.get(day)!.filter((p) => p.channel.id === c.id).map((p) => (
                            <div key={p.id} className={`-mx-2 grid gap-0.5 px-2 ${importantTint(p)}`}>
                              <div className="flex items-center justify-between">
                                <span className="font-bold">{vnTime(p.scheduledAt)}</span>{editButton(p)}
                              </div>
                              <PostTitle post={p} from={from} />
                              <span className="text-meta"><AssigneeName post={p} avatar={false} /></span>
                              <PostBadges post={p} due={p.dueState === "due" || p.dueState === "overdue"} />
                            </div>
                          ))}
                          {addButton(day, c)}
                        </div>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </TableShell>
            <div className="grid gap-4 xl:hidden">
              {rows.map((c) => {
                const own = posts.filter((p) => p.channel.id === c.id);
                return (
                  <section key={c.id} aria-labelledby={`channel-${c.id}`} className="ui-card px-4">
                    <div className="flex items-center justify-between gap-2 border-b border-line">
                      <h2 id={`channel-${c.id}`} className="flex min-h-11 flex-wrap items-center gap-x-2 text-body">
                        <ChannelMark kind={c.kind} label={c.name} />
                        <span className="text-meta font-normal text-muted">{vi.common.posts(own.length)}</span>
                      </h2>
                      {addButton(defaultDay, c)}
                    </div>
                    {own.length === 0 && <p className="py-3 text-muted">{vi.plan.emptyDay}</p>}
                    <ul className="divide-y divide-line">
                      {own.map((p) => (
                        <AgendaItem key={p.id} post={p} from={from} action={editButton(p)}
                          lead={<>{dayMonth(vnDate(p.scheduledAt))}<span className="block font-normal">{vnTime(p.scheduledAt)}</span></>} />
                      ))}
                    </ul>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>

      {bulk && (
        <BulkAssignBar posts={assignable} selected={bulk} onSelect={setBulk} members={members} onBusy={setBulkBusy} />
      )}
      {creating && (
        <CreatePostSheet channels={channels} members={members} assets={assets} onAssetsChange={setAssets}
          defaultDate={creating.date} defaultChannelId={creating.channelId} onClose={() => setCreating(null)}
          onCreated={(ids, firstDate) => {
            setCreating(null);
            toast(vi.post.created(ids.length));
            const target = weekStartOfYmd(firstDate);
            if (target !== week) router.push(buildQuery("/plan", { ...urlParams, week: target }));
          }} />
      )}
      {editing && (
        <EditPostSheet post={posts.find((p) => p.id === editing.id) ?? editing} members={members} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

function AgendaItem({ post, lead, from, channel, action }: {
  post: PostView;
  lead: React.ReactNode;
  from: string;
  channel?: boolean;
  action?: React.ReactNode;
}) {
  return (
    <li className={`-mx-4 grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-start gap-x-2 px-4 py-3 ${importantTint(post)}`}>
      <span className="font-bold">{lead}</span>
      <div className="grid gap-1 md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1.4fr)] md:gap-x-4">
        {channel && <ChannelMark kind={post.channel.kind} label={post.channel.name} className="self-start md:order-2" />}
        <PostTitle post={post} from={from} className={channel ? "md:order-1" : "md:col-span-2"} />
        <span className="md:order-3"><AssigneeName post={post} avatar={false} /></span>
        <span className="flex flex-wrap content-start gap-1 md:order-4">
          <ImportantBadge post={post} />
          <StatusBadge status={post.status} label={vi.status[post.status]} />
          {(post.dueState === "due" || post.dueState === "overdue") && <DueBadge state={post.dueState} label={vi.due[post.dueState]} />}
        </span>
      </div>
      {action || <span />}
    </li>
  );
}
