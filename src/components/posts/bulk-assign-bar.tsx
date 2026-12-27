"use client";

import { useState } from "react";
import { Button, Select } from "@/components/ui";
import { vi } from "@/content/vi";
import type { ErrorCode, MemberView, PostView } from "@/domain/types";
import { updatePostAction } from "@/server/actions";
import { useToast } from "./toast-provider";

/** Thanh dính đáy: giao các bài đã chọn cho một người. Bài lỗi vẫn được chọn, các bài khác vẫn được giao. */
export function BulkAssignBar({ posts, selected, onSelect, members, onBusy }: {
  /** Các bài đang hiện mà người dùng được giao. Chỉ những bài này mới bị tác động. */
  posts: PostView[];
  selected: ReadonlySet<string>;
  onSelect: (ids: ReadonlySet<string>) => void;
  members: MemberView[];
  onBusy: (busy: boolean) => void;
}) {
  const [person, setPerson] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failed, setFailed] = useState<{ id: string; title: string; error: ErrorCode }[]>([]);
  const toast = useToast();
  const chosen = posts.filter((p) => selected.has(p.id));
  const unassigned = posts.filter((p) => !p.assignee);
  const member = members.find((m) => m.id === person);

  async function assign() {
    if (!member || chosen.length === 0) return;
    onBusy(true);
    setFailed([]);
    const errors: typeof failed = [];
    let stop: ErrorCode | null = null;
    // Lần lượt từng bài: mỗi bài có version riêng, bài này lỗi không ảnh hưởng bài kia.
    for (const [i, post] of chosen.entries()) {
      setProgress({ done: i, total: chosen.length });
      if (!stop) {
        const result = await updatePostAction(post.id, post.version, { assigneeId: member.id })
          .catch(() => ({ ok: false, error: "unexpected" }) as const);
        if (result.ok) continue;
        errors.push({ id: post.id, title: post.title, error: result.error });
        // Hết phiên thì các bài sau cũng sẽ lỗi: không gửi nữa.
        if (result.error === "unauthenticated") stop = result.error;
      } else errors.push({ id: post.id, title: post.title, error: stop });
    }
    setProgress(null);
    onBusy(false);
    setFailed(errors);
    onSelect(new Set(errors.map((e) => e.id)));
    const done = chosen.length - errors.length;
    if (done > 0) toast(vi.plan.bulkDone(done, member.name));
  }

  return (
    <section aria-label={vi.plan.bulk}
      className="sticky bottom-0 z-10 -mx-gutter shadow-[0_-4px_12px_rgb(50_42_40_/_8%)] grid gap-2 border-t border-line bg-surface px-gutter pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {failed.length > 0 && (
        <div role="alert" className="max-h-[30dvh] overflow-y-auto rounded-ui bg-danger-soft px-3 py-2 text-danger">
          <p className="font-semibold">{vi.plan.bulkFailed(failed.length)}</p>
          <ul className="list-disc pl-5">
            {failed.map((f) => <li key={f.id} className="wrap-anywhere"><span className="font-medium">{f.title}</span>: {f.error === "conflict" ? vi.plan.bulkConflict : vi.errors[f.error]}</li>)}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="mr-auto font-semibold">
          {progress ? vi.plan.bulkProgress(progress.done, progress.total) : chosen.length ? vi.plan.bulkSelected(chosen.length) : vi.plan.bulkHint}
        </p>
        <Button variant="ghost" className="max-sm:w-full" disabled={progress !== null || unassigned.length === 0}
          onClick={() => onSelect(new Set([...chosen, ...unassigned].map((p) => p.id)))}>
          {vi.plan.bulkUnassigned(unassigned.length)}
        </Button>
        <Select filter aria-label={vi.plan.bulkPerson} className="w-auto! min-w-0 flex-1 sm:max-w-56" value={person} disabled={progress !== null}
          onChange={(e) => setPerson(e.target.value)}>
          <option value="">{vi.plan.bulkPerson}</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
        <Button busy={progress !== null} disabled={!member || chosen.length === 0} onClick={assign}>{vi.plan.bulkSubmit(chosen.length)}</Button>
      </div>
    </section>
  );
}
