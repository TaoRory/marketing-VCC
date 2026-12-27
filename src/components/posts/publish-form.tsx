"use client";

import { useRef, useState } from "react";
import { Button, Field, Input, Textarea } from "@/components/ui";
import { vi } from "@/content/vi";
import type { ChannelKind, ErrorCode } from "@/domain/types";
import { checkPublishProof, urlRequired } from "@/domain/workflow";
import { ActionAlert, ConfirmDialog, DateTimeFields, fieldProps, focusFirstError, vnNow, type ActionError } from "./form";
import { toIso } from "./format";

export type PublishInput = { url: string; publishedAt: string; note?: string };

/** Liên kết và thời điểm đăng thật (giờ VN): dùng để ghi nhận bài đã đăng và để quản lý sửa lại. */
export function PublishForm({ id, kind, initial, confirm, submitLabel, pending, error, onSubmit }: {
  id: string;
  /** Email và Zalo không bắt buộc có liên kết, khi đó cần ghi chú xác nhận. */
  kind: ChannelKind;
  initial: { url: string; date: string; time: string };
  /** Hỏi lại trước khi gửi. */
  confirm?: boolean;
  submitLabel: string;
  pending: boolean;
  error: ActionError | null;
  onSubmit: (input: PublishInput) => void;
}) {
  const form = useRef<HTMLFormElement>(null);
  const needsUrl = urlRequired(kind);
  const [url, setUrl] = useState(initial.url);
  const [note, setNote] = useState("");
  const [when, setWhen] = useState({ date: initial.date, time: initial.time });
  const [touched, setTouched] = useState(Boolean(initial.url));
  const [problem, setProblem] = useState<{ url?: ErrorCode; when?: string }>({});
  const [asking, setAsking] = useState<PublishInput | null>(null);

  const server = error?.code;
  const urlCode = problem.url ?? (server === "missing_url" || server === "invalid_url" ? server : undefined);
  // Kênh không bắt buộc liên kết mà thiếu cả hai: báo ở ô ghi chú.
  const noteError = (!needsUrl && urlCode === "missing_url") || note.length > 2000 || error?.fields?.note ? vi.post.proofRequired : undefined;
  const urlError = urlCode && !(urlCode === "missing_url" && !needsUrl) ? vi.errors[urlCode] : undefined;
  const whenError = problem.when
    ?? (server === "future_publish_date" ? vi.errors.future_publish_date : error?.fields?.publishedAt && vi.post.fieldErrors.publishedAt);
  const shownInline = urlCode === server || server === "future_publish_date";

  function submit() {
    const publishedAt = toIso(when.date, when.time);
    const next = {
      url: checkPublishProof(kind, url, note) ?? undefined,
      when: !publishedAt ? vi.post.fieldErrors.publishedAt
        : new Date(publishedAt).getTime() > Date.now() ? vi.errors.future_publish_date : undefined,
    };
    setProblem(next);
    if (next.url || next.when || !publishedAt || note.length > 2000) return focusFirstError(form.current);
    const input: PublishInput = { url: url.trim(), publishedAt, ...(note.trim() ? { note: note.trim() } : {}) };
    if (confirm) setAsking(input);
    else onSubmit(input);
  }

  return (
    <>
      <form id={id} ref={form} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field htmlFor={`${id}-url`} label={needsUrl ? vi.post.publishedUrl : vi.post.linkOptional} hint={vi.post.urlHint} error={urlError}>
          <Input {...fieldProps(`${id}-url`, urlError, true)} type="url" inputMode="url" autoComplete="off" required={needsUrl}
            placeholder={vi.post.urlPlaceholder} value={url} onChange={(e) => setUrl(e.target.value)}
            // Trang có thể đã mở từ lâu: lấy lại giờ hiện tại nếu người dùng chưa tự nhập.
            onFocus={() => { if (!touched) setWhen(vnNow()); }} />
        </Field>
        {!needsUrl && (
          <Field htmlFor={`${id}-note`} label={vi.post.proofNote} hint={vi.post.proofHint} error={noteError}>
            <Textarea {...fieldProps(`${id}-note`, noteError, true)} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        )}
        <DateTimeFields id={`${id}-when`} {...when} onChange={(value) => { setTouched(true); setWhen(value); }}
          labels={{ date: vi.post.publishedDate, time: vi.post.publishedTime }} hint={vi.post.timeHint} error={whenError} />
        {!shownInline && <ActionAlert error={error} />}
        <Button type="submit" busy={pending} className="w-full">{pending ? vi.common.saving : submitLabel}</Button>
      </form>
      {asking && (
        <ConfirmDialog title={vi.post.publish} confirm={vi.post.publish} busy={pending} onClose={() => setAsking(null)}
          onConfirm={() => { onSubmit(asking); setAsking(null); }}>
          <p>{vi.post.publishConfirm}</p>
          <p className="wrap-anywhere text-muted">{asking.url || asking.note}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
