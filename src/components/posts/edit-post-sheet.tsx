"use client";

import { useRef, useState } from "react";
import { Button, Checkbox, Dialog, Field, Input, Select, Sheet, Textarea } from "@/components/ui";
import { vi } from "@/content/vi";
import {
  LANGUAGES, PILLARS, PRODUCTS, type ChannelView, type Language, type MemberView, type Pillar, type PostView, type Product,
} from "@/domain/types";
import { vnDate, vnTime } from "@/domain/week";
import { updatePostAction } from "@/server/actions";
import { ActionAlert, DateTimeFields, fieldError, fieldProps, focusFirstError, useAction, useDiscard } from "./form";
import { fullDateTime, toIso } from "./format";
import { useToast } from "./toast-provider";

type Values = {
  title: string;
  brief: string;
  pillar: Pillar;
  product: Product;
  language: Language;
  channelId: string;
  assigneeId: string;
  when: { date: string; time: string };
  important: boolean;
};

const valuesOf = (p: PostView): Values => ({
  title: p.title,
  brief: p.brief ?? "",
  pillar: p.pillar,
  product: p.product,
  language: p.language,
  channelId: p.channel.id,
  assigneeId: p.assignee?.id ?? "",
  when: { date: vnDate(p.scheduledAt), time: vnTime(p.scheduledAt) },
  important: p.important,
});

export type EditPostSheetProps = {
  /** Bản mới nhất của bài. Trường chưa đụng tới luôn đi theo bản này. */
  post: PostView;
  members: MemberView[];
  /** Bỏ trống = chỉ giao bài và đổi lịch. */
  channels?: ChannelView[];
  onClose: () => void;
};

/** Quản lý sửa thông tin bài. Chỉ gửi các trường đã đổi, nên không ghi đè phần người khác vừa sửa. */
export function EditPostSheet({ post, members, channels, onClose }: EditPostSheetProps) {
  const form = useRef<HTMLFormElement>(null);
  const [edits, setEdits] = useState<Partial<Values>>({});
  const [submitted, setSubmitted] = useState(false);
  const [conflicted, setConflicted] = useState(false);
  const { pending, error, setError, run } = useAction();
  const toast = useToast();
  const full = channels !== undefined;

  const saved = valuesOf(post);
  const v: Values = { ...saved, ...edits };
  const channel = channels?.find((c) => c.id === v.channelId) ?? post.channel;
  const movedChannel = v.channelId !== saved.channelId;
  if (!edits.language && movedChannel) v.language = channel.language;
  const edit = <K extends keyof Values>(key: K, value: Values[K]) => setEdits((e) => ({ ...e, [key]: value }));

  const iso = toIso(v.when.date, v.when.time);
  const movedTime = v.when.date !== saved.when.date || v.when.time !== saved.when.time;
  const patch: Parameters<typeof updatePostAction>[2] = {};
  if (v.title.trim() !== saved.title) patch.title = v.title;
  if (v.brief !== saved.brief) patch.brief = v.brief;
  if (v.pillar !== saved.pillar) patch.pillar = v.pillar;
  if (v.product !== saved.product) patch.product = v.product;
  if (movedChannel) patch.channelId = v.channelId;
  if (movedChannel || v.language !== saved.language) patch.language = v.language;
  if (v.assigneeId !== saved.assigneeId) patch.assigneeId = v.assigneeId || null;
  if (v.important !== saved.important) patch.important = v.important;
  if (movedTime && iso) patch.scheduledAt = iso;
  const dirty = Object.keys(patch).length > 0 || movedTime;
  const discard = useDiscard(dirty, onClose);

  const titleError = submitted && !v.title.trim() ? vi.post.fieldErrors.title : fieldError(error, "title");
  const timeError = submitted && !iso ? vi.post.fieldErrors.scheduledAt : fieldError(error, "scheduledAt");
  const briefError = v.brief.length > 5000 ? vi.post.fieldErrors.brief : fieldError(error, "brief");
  /** Sau khi trùng sửa: cho thấy giá trị đang lưu của trường mình đã đổi. */
  const hint = (changed: boolean, value: string, fallback?: string) =>
    conflicted && changed ? vi.post.savedValue(value || "—") : fallback;

  function submit() {
    setSubmitted(true);
    if (!v.title.trim() || !iso || briefError) return focusFirstError(form.current);
    if (!dirty) return onClose();
    run(async () => {
      const result = await updatePostAction(post.id, post.version, patch);
      if (!result.ok && result.error === "conflict") setConflicted(true);
      return result;
    }, (next) => {
      const keys = Object.keys(patch).join();
      toast(keys === "assigneeId" && next.assignee ? vi.plan.assigned(next.assignee.name)
        : keys === "scheduledAt" ? vi.plan.rescheduled : vi.post.saved);
      onClose();
    });
  }

  const withCurrent = <T extends { id: string }>(list: T[], current: T | null) =>
    current && !list.some((x) => x.id === current.id) ? [current, ...list] : list;
  const Box = full ? Sheet : Dialog;
  return (
    <Box open onClose={discard.requestClose} title={full ? vi.post.edit : vi.plan.quickEdit} closeLabel={vi.common.close}
      footer={
        <>
          <Button variant="secondary" onClick={discard.requestClose}>{vi.common.back}</Button>
          <Button type="submit" form="edit-post" busy={pending}>{pending ? vi.common.saving : vi.common.save}</Button>
        </>
      }>
      <form id="edit-post" ref={form} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <ActionAlert error={error} onReload={() => setError(null)}
          message={fieldError(error, "channelId") ? vi.errors.invalid_input : undefined} />
        {full ? (
          <>
            <Field htmlFor="edit-title" label={vi.post.titleLabel} error={titleError} hint={hint("title" in patch, saved.title)}>
              <Input {...fieldProps("edit-title", titleError, hint("title" in patch, saved.title))} value={v.title} maxLength={300} required
                onChange={(e) => edit("title", e.target.value)} />
            </Field>
            <Field htmlFor="edit-brief" label={vi.post.brief} error={briefError} hint={hint("brief" in patch, saved.brief, vi.post.briefHint)}>
              <Textarea {...fieldProps("edit-brief", briefError, true)} value={v.brief} onChange={(e) => edit("brief", e.target.value)} />
            </Field>
            <Field htmlFor="edit-channel" label={vi.common.channel} error={fieldError(error, "channelId")} hint={hint(movedChannel, post.channel.name)}>
              <Select {...fieldProps("edit-channel", fieldError(error, "channelId"), hint(movedChannel, post.channel.name))} value={v.channelId}
                onChange={(e) => edit("channelId", e.target.value)}>
                {withCurrent(channels, post.channel).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
          </>
        ) : (
          <p className="font-semibold wrap-anywhere">{post.title} <span className="font-normal text-muted">· {post.channel.name}</span></p>
        )}
        <Field htmlFor="edit-assignee" label={vi.common.assignee} error={fieldError(error, "assigneeId")}
          hint={hint("assigneeId" in patch, post.assignee?.name ?? vi.common.unassigned)}>
          <Select {...fieldProps("edit-assignee", fieldError(error, "assigneeId"), hint("assigneeId" in patch, " "))} value={v.assigneeId}
            onChange={(e) => edit("assigneeId", e.target.value)}>
            {(post.status === "planned" || !post.assignee) && <option value="">{vi.common.unassigned}</option>}
            {withCurrent(members, post.assignee).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        <DateTimeFields id="edit-when" {...v.when} onChange={(when) => edit("when", when)} error={timeError}
          labels={{ date: vi.post.date, time: vi.post.time }} hint={hint(movedTime, fullDateTime(post.scheduledAt), vi.common.timezone)} />
        <div>
          <Checkbox label={vi.post.importantLabel} aria-describedby="edit-important-hint" checked={v.important}
            onChange={(e) => edit("important", e.target.checked)} />
          <p id="edit-important-hint" className="text-meta text-muted">{vi.post.importantHint}</p>
        </div>
        {full && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="edit-pillar" label={vi.common.pillar} hint={hint("pillar" in patch, vi.pillar[saved.pillar])}>
              <Select id="edit-pillar" value={v.pillar} onChange={(e) => edit("pillar", e.target.value as Pillar)}>
                {PILLARS.map((p) => <option key={p} value={p}>{vi.pillar[p]}</option>)}
              </Select>
            </Field>
            <Field htmlFor="edit-product" label={vi.common.product} hint={hint("product" in patch, vi.product[saved.product])}>
              <Select id="edit-product" value={v.product} onChange={(e) => edit("product", e.target.value as Product)}>
                {PRODUCTS.map((p) => <option key={p} value={p}>{vi.product[p]}</option>)}
              </Select>
            </Field>
            <Field htmlFor="edit-language" label={vi.common.language} hint={hint(v.language !== saved.language, vi.language[saved.language])}>
              <Select id="edit-language" value={v.language} onChange={(e) => edit("language", e.target.value as Language)}>
                {LANGUAGES.map((l) => <option key={l} value={l}>{vi.language[l]}</option>)}
              </Select>
            </Field>
          </div>
        )}
      </form>
      {discard.dialog}
    </Box>
  );
}
