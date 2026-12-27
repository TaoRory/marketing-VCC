"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { Button, Dialog, Field, Input } from "@/components/ui";
import { vi } from "@/content/vi";
import type { ErrorCode, Result } from "@/domain/types";
import { isHhmm, isYmd, vnDate, vnTime } from "@/domain/week";
import { fullDate, weekdayName } from "./format";

export type ActionError = { code: ErrorCode; fields?: Record<string, string[]> };

/**
 * Gọi một server action: khoá lặp, giữ lỗi để hiện tại chỗ, kể cả khi mất mạng.
 * Dữ liệu đang nhập nằm ở component gọi nên không bao giờ mất khi lỗi.
 */
export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<ActionError | null>(null);
  function run<T>(call: () => Promise<Result<T>>, onOk: (data: T) => void) {
    setError(null);
    start(async () => {
      let result: Result<T>;
      try {
        result = await call();
      } catch {
        result = { ok: false, error: "unexpected" };
      }
      start(() => {
        if (result.ok) onOk(result.data);
        else setError({ code: result.error, fields: result.fields });
      });
    });
  }
  return { pending, error, setError, run };
}

/** Lỗi từ máy chủ, kèm lối ra: đăng nhập lại hoặc tải lại dữ liệu mới. */
export function ActionAlert({ error, onReload, message }: { error: ActionError | null; onReload?: () => void; message?: string }) {
  const router = useRouter();
  if (!error) return null;
  const reload = ["conflict", "not_found", "invalid_transition", "forbidden"].includes(error.code);
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-ui bg-danger-soft px-3 py-2 text-danger">
      <p className="min-w-0 flex-1 basis-48">{message ?? (error.fields?.channelId?.some(isDuplicate) ? vi.post.duplicateChannel : vi.errors[error.code])}</p>
      {reload && (
        <Button variant="secondary" onClick={() => { router.refresh(); onReload?.(); }}>{vi.common.reload}</Button>
      )}
      {error.code === "unauthenticated" && (
        <a href="/login" target="_blank" rel="noreferrer" className="ui-target inline-flex items-center font-semibold underline">
          {vi.login.title} ({vi.common.newTab})
        </a>
      )}
    </div>
  );
}

/** Trùng kênh trong cùng nhóm: lúc tạo là "duplicate", lúc sửa hoặc khôi phục là "taken_in_group". */
const isDuplicate = (code: string) => code === "duplicate" || code === "taken_in_group";

type FieldKey = keyof typeof vi.post.fieldErrors;
/** Câu báo lỗi cho một trường từ `fields` của máy chủ. */
export function fieldError(error: ActionError | null, key: string): string | undefined {
  if (!error?.fields) return undefined;
  const codes = Object.entries(error.fields).filter(([k]) => k === key || k.startsWith(`${key}.`)).flatMap(([, v]) => v);
  if (key === "channelId" && codes.some(isDuplicate)) return vi.post.duplicateChannel;
  const hit = codes.length > 0;
  return hit && key in vi.post.fieldErrors ? vi.post.fieldErrors[key as FieldKey] : undefined;
}

export const vnNow = () => {
  const now = new Date();
  return { date: vnDate(now), time: vnTime(now) };
};

/** Thuộc tính trợ năng cho ô nhập nằm trong Field. */
export const fieldProps = (id: string, error?: ReactNode, hint?: ReactNode) => ({
  id,
  "aria-invalid": error ? true : undefined,
  "aria-describedby": [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(" ") || undefined,
});

/** Ngày và giờ theo giờ Việt Nam: giá trị là chuỗi, không đụng tới múi giờ của trình duyệt. */
export function DateTimeFields({ id, date, time, onChange, labels, error, hint, max, disabled }: {
  id: string;
  date: string;
  time: string;
  onChange: (value: { date: string; time: string }) => void;
  labels: { date: string; time: string };
  error?: string;
  hint?: ReactNode;
  max?: string;
  disabled?: boolean;
}) {
  const props = fieldProps(id, error, hint);
  return (
    <div className="grid gap-1.5">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,8rem)] gap-3">
        <Field htmlFor={`${id}-date`} label={labels.date}>
          <Input {...props} id={`${id}-date`} type="date" required value={date} max={max} disabled={disabled}
            onChange={(e) => onChange({ date: e.target.value, time })} />
        </Field>
        <Field htmlFor={`${id}-time`} label={labels.time}>
          <Input {...props} id={`${id}-time`} type="time" required value={time} disabled={disabled}
            onChange={(e) => onChange({ date, time: e.target.value })} />
        </Field>
      </div>
      {/* Chrome tiếng Anh hiện tháng trước ngày, nên luôn đọc lại ngày theo kiểu Việt Nam. */}
      {isYmd(date) && <p className="font-medium">{weekdayName(date)}, {fullDate(date)}{isHhmm(time) && ` · ${time}`}</p>}
      {hint && <div id={`${id}-hint`} className="text-meta text-muted">{hint}</div>}
      {error && <div role="alert" id={`${id}-error`} className="text-danger">{error}</div>}
    </div>
  );
}

/** Đưa tiêu điểm tới trường lỗi đầu tiên sau khi React vẽ lỗi. */
export function focusFirstError(root: HTMLElement | null) {
  requestAnimationFrame(() => root?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
}

export function ConfirmDialog({ title, children, confirm, danger, busy, onConfirm, onClose, cancel }: {
  title: string;
  children?: ReactNode;
  confirm: string;
  cancel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open onClose={onClose} title={title} closeLabel={vi.common.close}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{cancel ?? vi.common.back}</Button>
          <Button variant={danger ? "danger" : "primary"} busy={busy} onClick={onConfirm}>{confirm}</Button>
        </>
      }>
      <div className="grid gap-3">{children}</div>
    </Dialog>
  );
}

/** Hỏi trước khi đóng hộp thoại đang có dữ liệu chưa lưu. Đặt `dialog` ngoài form. */
export function useDiscard(dirty: boolean, onClose: () => void) {
  const [asking, setAsking] = useState(false);
  return {
    requestClose: () => (dirty ? setAsking(true) : onClose()),
    dialog: asking && (
      <ConfirmDialog title={vi.common.discardTitle} confirm={vi.common.discard} cancel={vi.common.keepEditing} danger
        onConfirm={onClose} onClose={() => setAsking(false)}>
        <p>{vi.common.discardHint}</p>
      </ConfirmDialog>
    ),
  };
}

/** Phần thu gọn, có mũi tên báo mở được. */
export function Disclosure({ label, open, children }: { label: ReactNode; open?: boolean; children: ReactNode }) {
  return (
    <details className="group" open={open}>
      <summary className="ui-target flex cursor-pointer list-none items-center gap-1 font-medium text-brand [&::-webkit-details-marker]:hidden">
        <ChevronDown size={16} aria-hidden className="transition-transform group-open:rotate-180" />{label}
      </summary>
      {children}
    </details>
  );
}
