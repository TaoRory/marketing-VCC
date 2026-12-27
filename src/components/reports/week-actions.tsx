"use client";

import { Printer } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type Ref } from "react";
import { useToast } from "@/components/posts/toast-provider";
import { Button, Dialog, Field, Textarea } from "@/components/ui";
import { vi } from "@/content/vi";
import type { ErrorCode } from "@/domain/types";
import { closeWeekAction, recloseWeekAction } from "@/server/actions";

const t = vi.reports;
const NOTES = ["highlights", "issues", "nextWeek"] as const;
type Notes = Record<(typeof NOTES)[number], string>;
const EMPTY: Notes = { highlights: "", issues: "", nextWeek: "" };

// Bản nháp ghi chú giữ trong cửa sổ trình duyệt: không mất khi lỡ đóng hộp thoại hoặc tải lại trang.
const draftKey = (week: string) => `report-notes:${week}`;
function readDraft(week: string): Notes {
  try {
    const saved: unknown = JSON.parse(sessionStorage.getItem(draftKey(week)) ?? "null");
    if (!saved || typeof saved !== "object") return EMPTY;
    const text = (key: string) => {
      const value = (saved as Record<string, unknown>)[key];
      return typeof value === "string" ? value : "";
    };
    return { highlights: text("highlights"), issues: text("issues"), nextWeek: text("nextWeek") };
  } catch {
    return EMPTY;
  }
}
function writeDraft(week: string, notes: Notes | null) {
  try {
    if (notes) sessionStorage.setItem(draftKey(week), JSON.stringify(notes));
    else sessionStorage.removeItem(draftKey(week));
  } catch {
    // Trình duyệt chặn lưu trữ: bản nháp chỉ còn trong hộp thoại đang mở.
  }
}

const errorText = (error: ErrorCode, own: Partial<Record<ErrorCode, string>>) => own[error] ?? vi.errors[error];

function NoteFields({ notes, first, onChange }: {
  notes: Notes; first?: Ref<HTMLTextAreaElement>; onChange: (key: keyof Notes, value: string) => void;
}) {
  return NOTES.map((key, i) => (
    <Field key={key} htmlFor={`note-${key}`} label={t[key]} hint={vi.common.optional}>
      <Textarea id={`note-${key}`} ref={i === 0 ? first : undefined} rows={3} maxLength={10000}
        aria-describedby={`note-${key}-hint`} value={notes[key]} onChange={e => onChange(key, e.target.value)} />
    </Field>
  ));
}

export function CloseWeekButton({ week, ended, className = "" }: { week: string; ended: boolean; className?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Notes>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closedByOther, setClosedByOther] = useState(false);
  const first = useRef<HTMLTextAreaElement>(null);

  function update(key: keyof Notes, value: string) {
    const next = { ...notes, [key]: value };
    setNotes(next);
    writeDraft(week, next);
  }

  function close() {
    if (busy) return;
    setOpen(false);
    // Tải bản người khác đã chốt sau khi đóng, vì tải ngay sẽ gỡ hộp thoại cùng ghi chú đang nhập.
    if (closedByOther) router.refresh();
  }

  async function submit() {
    setBusy(true);
    setError(null);
    const result = await closeWeekAction(week, notes).catch(() => ({ ok: false, error: "unexpected" }) as const);
    setBusy(false);
    if (!result.ok) {
      setClosedByOther(result.error === "conflict");
      return setError(errorText(result.error, { conflict: t.alreadyClosed }));
    }
    writeDraft(week, null);
    setOpen(false);
    toast(t.closedToast);
    router.push(`/reports/${week}`);
  }

  return (
    <>
      <Button className={className} onClick={() => { setNotes(readDraft(week)); setError(null); setClosedByOther(false); setOpen(true); }}>
        {t.close}
      </Button>
      {open && (
        <Dialog open title={t.closeConfirm} closeLabel={vi.common.close} initialFocusRef={first}
          onClose={close}
          footer={<>
            <Button variant="secondary" disabled={busy} onClick={close}>{vi.common.cancel}</Button>
            <Button busy={busy} disabled={closedByOther} onClick={submit}>{busy ? vi.common.saving : t.close}</Button>
          </>}>
          <div className="grid gap-4">
            <p>{t.closeHint}</p>
            {!ended && <p className="rounded-ui bg-warning-soft px-3 py-2 text-warning">{t.closeEarly}</p>}
            <NoteFields notes={notes} first={first} onChange={update} />
            {error && <p role="alert" className="text-danger">{error}</p>}
          </div>
        </Dialog>
      )}
    </>
  );
}

/** closedAt: thời điểm chốt đang hiện trên màn hình, để không ghi đè bản người khác vừa cập nhật. */
export function UpdateReportButton({ week, closedAt, notes: saved }: {
  week: string; closedAt: string; notes: Record<keyof Notes, string | null>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [notes, setNotes] = useState<Notes>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const first = useRef<HTMLTextAreaElement>(null);

  function close() {
    if (busy) return;
    setOpen(false);
    if (stale) router.refresh();
  }

  async function submit() {
    setBusy(true);
    setError(null);
    const result = await recloseWeekAction(week, closedAt, notes).catch(() => ({ ok: false, error: "unexpected" }) as const);
    setBusy(false);
    if (!result.ok) {
      setStale(result.error === "conflict");
      return setError(errorText(result.error, { conflict: t.reclosed }));
    }
    setOpen(false);
    toast(t.updatedToast);
    router.refresh();
  }

  return (
    <>
      <Button variant="secondary" onClick={() => {
        setNotes({ highlights: saved.highlights ?? "", issues: saved.issues ?? "", nextWeek: saved.nextWeek ?? "" });
        setError(null);
        setOpen(true);
      }}>{t.update}</Button>
      {open && (
        <Dialog open title={t.updateConfirm} closeLabel={vi.common.close} initialFocusRef={first}
          onClose={close}
          footer={<>
            <Button variant="secondary" disabled={busy} onClick={close}>{vi.common.cancel}</Button>
            <Button busy={busy} disabled={stale} onClick={submit}>{busy ? vi.common.saving : t.update}</Button>
          </>}>
          <div className="grid gap-4">
            <p>{t.updateHint}</p>
            <NoteFields notes={notes} first={first} onChange={(key, value) => setNotes(n => ({ ...n, [key]: value }))} />
            {error && <p role="alert" className="text-danger">{error}</p>}
          </div>
        </Dialog>
      )}
    </>
  );
}

export function PrintButton() {
  return <Button variant="secondary" onClick={() => window.print()}><Printer size={16} aria-hidden />{t.print}</Button>;
}
