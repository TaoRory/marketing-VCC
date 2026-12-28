"use client";

import { ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { useState } from "react";
import { ImportantBadge, PostTitle, importantTint, postHref, shortDateTime, weekLabel } from "@/components/posts";
import { ConfirmDialog, useAction } from "@/components/posts/form";
import { useToast } from "@/components/posts/toast-provider";
import { Button, ChannelMark, DueBadge, EmptyState, SegmentedControl, Select, StatusBadge, TableShell } from "@/components/ui";
import { vi } from "@/content/vi";
import type { PostStatus, PostView } from "@/domain/types";
import { vnDate, weekStartOf } from "@/domain/week";
import { transitionPostAction } from "@/server/actions";
import { LinkButton } from "./link-button";
import { useUrlParams } from "./use-url-params";

const t = vi.tasks;

/** Việc tiếp theo của một bài, tính ở server theo quyền: chuyển ngay tại danh sách, mở trang bài, hoặc mở bài đã đăng. */
export type TaskStep =
  | { kind: "quick"; to: Extract<PostStatus, "in_progress" | "in_review"> }
  | { kind: "open"; label: string; primary: boolean }
  | { kind: "published"; url: string };
export type Task = { post: PostView; step: TaskStep };

type View = "todo" | "review" | "done";
const viewOf = (status: PostStatus): View =>
  status === "published" ? "done" : status === "in_review" ? "review" : "todo";

export function TaskList({ tasks, today }: { tasks: Task[]; today: string }) {
  const url = useUrlParams();
  const router = useRouter();
  const toast = useToast();
  const { pending, run } = useAction();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<PostView | null>(null);

  const raw = url.get("view");
  const view: View = raw === "review" || raw === "done" ? raw : "todo";
  const channel = url.get("channel");
  const week = url.get("week");

  const channels = new Map(tasks.map(({ post }) => [post.channel.id, post.channel.name]));
  const weeks = [...new Set(tasks.map(({ post }) => weekStartOf(post.scheduledAt)))].sort();
  const matches = tasks.filter(({ post }) =>
    (!channel || post.channel.id === channel) && (!week || weekStartOf(post.scheduledAt) === week));
  const inView = (v: View) => matches.filter(({ post }) => viewOf(post.status) === v);
  const shown = inView(view);

  function move(post: PostView, to: PostStatus) {
    setBusyId(post.id);
    run(
      async () => {
        const result = await transitionPostAction(post.id, post.version, to);
        if (!result.ok) {
          const stale = ["conflict", "invalid_transition", "not_found"].includes(result.error);
          toast(stale ? t.conflict : vi.errors[result.error], "danger");
          if (stale) router.refresh();
        }
        return result;
      },
      () => toast(vi.post.toasts[to]),
    );
    setConfirming(null);
  }

  function stepAction({ post, step }: Task): ReactNode {
    if (step.kind === "published") {
      return (
        <a href={step.url} target="_blank" rel="noopener noreferrer"
          className="ui-target inline-flex items-center gap-1.5 font-semibold underline underline-offset-4">
          {vi.common.openPublished}<span className="sr-only">: {post.title}</span>
          <ExternalLink size={14} className="shrink-0" aria-hidden />
        </a>
      );
    }
    if (step.kind === "open") {
      return (
        <LinkButton href={postHref(post.id, url.here)} variant={step.primary ? "primary" : "secondary"}>
          {step.label}<span className="sr-only">: {post.title}</span>
        </LinkButton>
      );
    }
    const busy = pending && busyId === post.id;
    return (
      <Button busy={busy} disabled={pending}
        onClick={() => (step.to === "in_review" ? setConfirming(post) : move(post, step.to))}>
        {busy ? vi.common.saving : vi.post.actions[step.to]}<span className="sr-only">: {post.title}</span>
      </Button>
    );
  }

  const groups: { key: string; title: string; items: Task[] }[] = view === "todo"
    ? [
        { key: "overdue", title: t.overdue, items: shown.filter(({ post }) => post.dueState === "overdue") },
        { key: "today", title: t.today, items: shown.filter(({ post }) => post.dueState !== "overdue" && vnDate(post.scheduledAt) === today) },
        { key: "upcoming", title: t.upcoming, items: shown.filter(({ post }) => post.dueState !== "overdue" && vnDate(post.scheduledAt) !== today) },
      ]
    : view === "review"
      ? [{ key: "review", title: t.review, items: shown }]
      : [{ key: "done", title: t.done, items: [...shown].reverse() }];

  if (tasks.length === 0) {
    return <EmptyState title={t.empty} action={<LinkButton href="/plan">{vi.dashboard.viewPlan}</LinkButton>} />;
  }
  const filtered = Boolean(channel || week);
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedControl label={t.view} value={view} onChange={v => url.set({ view: v === "todo" ? "" : v })}
          options={(["todo", "review", "done"] as const).map(v => ({ value: v, label: `${t[v]} (${inView(v).length})` }))} />
        <div className="flex w-full flex-wrap gap-2 md:w-auto">
          <Select filter aria-label={vi.common.channel} value={channel} className="min-w-0 flex-1 md:w-48 md:flex-none"
            onChange={e => url.set({ channel: e.target.value })}>
            <option value="">{vi.common.allChannels}</option>
            {[...channels].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
          <Select filter aria-label={vi.common.week} value={week} className="min-w-0 flex-1 md:w-48 md:flex-none"
            onChange={e => url.set({ week: e.target.value })}>
            <option value="">{t.allWeeks}</option>
            {weeks.map(start => <option key={start} value={start}>{weekLabel(start)}</option>)}
          </Select>
          {filtered && (
            <Button variant="ghost" onClick={() => url.set({ channel: "", week: "" })}>{vi.common.clearFilters}</Button>
          )}
        </div>
      </div>

      {shown.length === 0 && (
        <EmptyState title={filtered ? vi.dashboard.noMatch : { todo: t.clear, review: t.noReview, done: t.noDone }[view]} />
      )}
      {groups.filter(g => g.items.length > 0).map(group => (
        <section key={group.key} aria-labelledby={`group-${group.key}`} className="grid min-w-0 gap-3">
          <h2 id={`group-${group.key}`} className={group.key === "overdue" ? "text-danger" : undefined}>
            {group.title} <span className="font-normal text-muted">({group.items.length})</span>
          </h2>
          <TableShell label={group.title} wrapperClassName="hidden md:block">
            <thead>
              <tr>
                <th scope="col" className="w-40">{view === "done" ? vi.common.publishedAt : vi.common.scheduledAt}</th>
                <th scope="col">{vi.common.post}</th>
                <th scope="col" className="hidden w-48 xl:table-cell">{vi.common.channel}</th>
                <th scope="col" className="w-40">{vi.common.status}</th>
                <th scope="col" className="w-48">{t.nextStep}</th>
              </tr>
            </thead>
            <tbody>
              {group.items.map(task => (
                <tr key={task.post.id} className={importantTint(task.post)}>
                  <td><When post={task.post} /></td>
                  <td>
                    <PostTitle post={task.post} from={url.here} />
                    <span className="mt-1 block xl:hidden"><ChannelMark kind={task.post.channel.kind} label={task.post.channel.name} /></span>
                    <ReviewNote post={task.post} />
                  </td>
                  <td className="hidden xl:table-cell"><ChannelMark kind={task.post.channel.kind} label={task.post.channel.name} /></td>
                  <td><span className="flex flex-wrap gap-1"><ImportantBadge post={task.post} /><StatusBadge status={task.post.status} label={vi.status[task.post.status]} /></span></td>
                  <td>{stepAction(task)}</td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <ul className="ui-list md:hidden">
            {group.items.map(task => (
              <li key={task.post.id} className={`grid gap-2 py-3 ${task.post.important ? "px-3" : ""} ${importantTint(task.post)}`}>
                <PostTitle post={task.post} from={url.here} />
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <ChannelMark kind={task.post.channel.kind} label={task.post.channel.name} />
                  <When post={task.post} />
                </div>
                <ReviewNote post={task.post} />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="flex flex-wrap gap-1"><ImportantBadge post={task.post} /><StatusBadge status={task.post.status} label={vi.status[task.post.status]} /></span>
                  {stepAction(task)}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {confirming && (
        <ConfirmDialog title={vi.post.actions.in_review} confirm={vi.post.actions.in_review}
          onConfirm={() => move(confirming, "in_review")} onClose={() => setConfirming(null)}>
          <p className="font-semibold wrap-anywhere">{confirming.title}</p>
          <p>{vi.post.submitConfirm}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function When({ post }: { post: PostView }) {
  const at = post.publishedAt ?? post.scheduledAt;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 md:grid md:justify-items-start">
      <span className="font-medium whitespace-nowrap">{shortDateTime(at)}</span>
      <DueBadge state={post.dueState} label={vi.due[post.dueState]} />
    </span>
  );
}

function ReviewNote({ post }: { post: PostView }) {
  if (post.status !== "changes_requested" || !post.reviewNote) return null;
  return <p className="mt-1 line-clamp-1 text-warning">{vi.post.reviewNote}: {post.reviewNote}</p>;
}
