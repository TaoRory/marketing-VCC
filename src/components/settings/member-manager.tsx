"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { ActionAlert, ConfirmDialog, fieldProps, focusFirstError, useAction, useDiscard } from "@/components/posts/form";
import { useToast } from "@/components/posts/toast-provider";
import { Avatar, Badge, Button, EmptyState, Field, Input, PageHeader, Select, Sheet, TableShell } from "@/components/ui";
import { roleLabel, vi } from "@/content/vi";
import { ROLES, type MemberView, type Role } from "@/domain/types";
import { addMemberAction, updateMemberAction } from "@/server/actions";
import { ConflictNotice } from "./conflict-notice";
import { MemberEmail, hasNoEmail } from "./member-email";
import { pick, useEditForm } from "./use-edit-form";

const t = vi.members;
const FORM = "member-form";

type Props = {
  members: MemberView[];
  /** Người đang đăng nhập. */
  selfId: string;
  /** Thành viên có email trong ADMIN_EMAILS: đăng nhập lại là có lại quyền quản lý. */
  systemAdminIds: string[];
};

export function MemberManager({ members, selfId, systemAdminIds }: Props) {
  // "new" là thêm mới. Giữ id chứ không giữ bản cũ, để form nhận được dữ liệu mới sau khi tải lại.
  const [sheetId, setSheetId] = useState<string | null>(null);
  const editing = members.find(m => m.id === sheetId) ?? null;
  const [switching, setSwitching] = useState<MemberView | null>(null);

  const status = (m: MemberView) =>
    <Badge tone={m.active ? "success" : "neutral"}>{m.active ? vi.common.active : t.locked}</Badge>;
  const name = (m: MemberView) => (
    <span className="font-semibold wrap-anywhere">
      {m.name}{m.id === selfId && <span className="font-normal text-muted"> ({t.you})</span>}
    </span>
  );
  const edit = (m: MemberView) => (
    <Button variant="secondary" onClick={() => setSheetId(m.id)}>
      {vi.common.edit}<span className="sr-only">: {m.name}</span>
    </Button>
  );

  return (
    <div className="grid gap-section">
      <PageHeader title={t.title} description={t.description}>
        <Button onClick={() => setSheetId("new")}>{t.add}</Button>
      </PageHeader>
      {members.length === 0 ? <EmptyState title={t.empty} /> : (
        <>
          <TableShell label={t.title} wrapperClassName="hidden md:block">
            <thead>
              <tr>
                <th scope="col">{t.name}</th>
                <th scope="col" className="hidden xl:table-cell">{t.email}</th>
                <th scope="col">{t.role}</th>
                <th scope="col">{vi.common.status}</th>
                <th scope="col"><span className="sr-only">{vi.common.actions}</span></th>
              </tr>
            </thead>
            <tbody>
              {members.map(m => (
                <tr key={m.id}>
                  <td>
                    <span className="flex items-center gap-2">
                      <span aria-hidden className="contents"><Avatar name={m.name} /></span>
                      <span className="grid">
                        {name(m)}<span className="text-meta wrap-anywhere text-muted xl:hidden"><MemberEmail email={m.email} /></span>
                      </span>
                    </span>
                  </td>
                  <td className="hidden wrap-anywhere xl:table-cell"><MemberEmail email={m.email} /></td>
                  <td>{roleLabel(m)}{m.title && <span className="block text-meta text-muted">{t.access(vi.role[m.role])}</span>}</td>
                  <td>{status(m)}</td>
                  <td>
                    <span className="flex flex-wrap justify-end gap-2">
                      {edit(m)}
                      <Button variant={m.active ? "danger" : "secondary"} onClick={() => setSwitching(m)}>
                        {m.active ? t.lock : t.unlock}<span className="sr-only">: {m.name}</span>
                      </Button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <ul className="ui-list md:hidden">
            {members.map(m => (
              <li key={m.id} className="grid gap-1 py-3">
                <div className="flex items-start justify-between gap-3">{name(m)}{status(m)}</div>
                <p className="wrap-anywhere text-muted"><MemberEmail email={m.email} /></p>
                <div className="flex items-center justify-between gap-3"><p>{roleLabel(m)}{m.title && <span className="text-meta text-muted"> · {t.access(vi.role[m.role])}</span>}</p>{edit(m)}</div>
              </li>
            ))}
          </ul>
        </>
      )}
      {(editing || sheetId === "new") && (
        <MemberSheet key={sheetId} member={editing} self={editing?.id === selfId}
          systemAdmin={editing !== null && systemAdminIds.includes(editing.id)}
          onClose={() => setSheetId(null)}
          onSwitch={m => { setSheetId(null); setSwitching(m); }} />
      )}
      {switching && (
        <SwitchDialog member={switching} self={switching.id === selfId}
          systemAdmin={systemAdminIds.includes(switching.id)} onClose={() => setSwitching(null)} />
      )}
    </div>
  );
}

function SwitchDialog({ member, self, systemAdmin, onClose }: {
  member: MemberView; self: boolean; systemAdmin: boolean; onClose: () => void;
}) {
  const toast = useToast();
  const router = useRouter();
  const { pending, error, run } = useAction();
  const locking = member.active;
  return (
    <ConfirmDialog title={locking ? t.lockConfirm(member.name) : t.unlock} confirm={locking ? t.lock : t.unlock}
      danger={locking} busy={pending} onClose={() => { if (!pending) onClose(); }}
      onConfirm={() => run(
        async () => {
          const result = await updateMemberAction(member.id, { active: !locking }, { active: locking });
          if (!result.ok && result.error === "conflict") {
            toast(t.conflict, "danger");
            router.refresh();
            onClose();
          }
          return result;
        },
        () => { toast(locking ? t.lockedToast(member.name) : t.unlocked(member.name)); onClose(); },
      )}>
      <p className="font-semibold wrap-anywhere">{member.name} (<MemberEmail email={member.email} badge={false} />)</p>
      {locking && <p>{t.lockHint} {t.lockPosts}</p>}
      {locking && self && <p className="text-warning">{t.selfHint}</p>}
      {locking && systemAdmin && <p className="text-warning">{t.systemAdmin}</p>}
      <ActionAlert error={error} />
    </ConfirmDialog>
  );
}

/** stored: email đúng như máy chủ đang lưu, kể cả địa chỉ giả, để gửi làm giá trị đã thấy. Không có ô nhập. */
type MemberForm = { name: string; email: string; role: Role; title: string; stored: string };
const toForm = (member: MemberView | null): MemberForm =>
  member
    ? { name: member.name, email: hasNoEmail(member.email) ? "" : member.email, role: member.role, title: member.title ?? "", stored: member.email }
    : { name: "", email: "", role: "editor", title: "", stored: "" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function MemberSheet({ member, self, systemAdmin, onClose, onSwitch }: {
  member: MemberView | null; self: boolean; systemAdmin: boolean; onClose: () => void; onSwitch: (m: MemberView) => void;
}) {
  const toast = useToast();
  const { pending, error, run } = useAction();
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const { f, base, changed, overlaps, set, awaitLatest } = useEditForm(useMemo(() => toForm(member), [member]));
  const [checked, setChecked] = useState(false);
  const [rejected, setRejected] = useState<{ email: string; message: string } | null>(null);
  const dirty = changed.length > 0;
  const { requestClose, dialog } = useDiscard(dirty, onClose);

  const check = () => ({
    name: f.name.trim() ? undefined : t.nameRequired,
    // Người chưa có email thì ô trống nghĩa là chưa thay đổi.
    email: (member && !f.email.trim() && hasNoEmail(base.stored)) || (EMAIL.test(f.email.trim()) && !hasNoEmail(f.email))
      ? undefined : t.emailInvalid,
  });
  const errors: { name?: string; email?: string } = checked ? check() : {};
  const emailError = errors.email ?? (rejected?.email === f.email ? rejected.message : undefined);

  function submit(e: FormEvent) {
    e.preventDefault();
    setChecked(true);
    const found = check();
    if (found.name || found.email) return focusFirstError(form.current);
    // Chỉ gửi trường thật sự đổi, kèm giá trị đã thấy: màn hình cũ không trả lại quyền người khác vừa thu hồi.
    const next = { name: f.name.trim(), role: f.role, email: f.email.trim(), title: f.title.trim() };
    const keys = (["name", "role", "email", "title"] as const).filter(key => next[key] !== base[key]);
    if (member && keys.length === 0) return onClose();
    run(
      async () => {
        const result = member
          ? await updateMemberAction(member.id, pick({ ...next, title: next.title || null }, keys),
            pick({ name: base.name, role: base.role, email: base.stored, title: base.title || null }, keys))
          : await addMemberAction({ name: next.name, email: next.email, role: next.role, title: next.title || null });
        if (!result.ok && result.error === "conflict") {
          awaitLatest();
          router.refresh();
        }
        if (!result.ok && result.fields?.email) {
          setRejected({ email: f.email, message: result.fields.email.includes("taken") ? t.emailTaken : t.emailInvalid });
          focusFirstError(form.current);
        }
        return result;
      },
      saved => { toast(member ? t.saved : t.added(saved.name)); onClose(); },
    );
  }

  return (
    <>
      <Sheet open title={member ? t.edit : t.add} closeLabel={vi.common.close} onClose={() => { if (!pending) requestClose(); }}
        footer={<>
          <Button variant="secondary" disabled={pending} onClick={requestClose}>{vi.common.cancel}</Button>
          <Button type="submit" form={FORM} busy={pending}>
            {pending ? vi.common.saving : member ? vi.common.save : t.add}
          </Button>
        </>}>
        <form id={FORM} ref={form} noValidate onSubmit={submit} className="grid gap-4">
          <Field htmlFor="member-name" label={t.name} error={errors.name}>
            <Input {...fieldProps("member-name", errors.name)} required maxLength={100} autoComplete="off"
              value={f.name} onChange={e => set({ name: e.target.value })} />
          </Field>
          <Field htmlFor="member-email" label={t.email} error={emailError}
            hint={!member ? t.emailHint : hasNoEmail(base.stored) ? t.noEmailHint : t.emailEditHint}>
            <Input {...fieldProps("member-email", emailError, true)} type="email" required={!member || !hasNoEmail(base.stored)}
              maxLength={254} autoComplete="off" value={f.email} onChange={e => set({ email: e.target.value })} />
          </Field>
          <Field htmlFor="member-title" label={t.jobTitle} hint={t.jobTitleHint}>
            <Input {...fieldProps("member-title", undefined, true)} maxLength={60} autoComplete="off"
              value={f.title} onChange={e => set({ title: e.target.value })} />
          </Field>
          {self && f.email.trim() !== base.email && <p className="text-warning">{t.selfEmail}</p>}
          <Field htmlFor="member-role" label={t.role} hint={f.role === "admin" ? t.adminHint : t.editorHint}>
            <Select {...fieldProps("member-role", undefined, true)} value={f.role}
              onChange={e => set({ role: e.target.value as Role })}>
              {[...ROLES].reverse().map(role => <option key={role} value={role}>{vi.role[role]}</option>)}
            </Select>
          </Field>
          {member?.role === "admin" && f.role !== "admin" && self && <p className="text-warning">{t.selfHint}</p>}
          {member?.role === "admin" && f.role !== "admin" && systemAdmin && <p className="text-warning">{t.systemAdmin}</p>}
          {error?.code === "conflict" ? (
            <ConflictNotice overlaps={overlaps.filter(key => key !== "stored").map(key => ({
              label: key === "title" ? t.jobTitle : t[key], value: key === "role" ? vi.role[base.role] : base[key],
            }))} />
          ) : !(error?.fields?.email && emailError) && <ActionAlert error={error} />}
          {member && (
            <div className="border-t border-line pt-4 md:hidden">
              <Button variant={member.active ? "danger" : "secondary"} disabled={pending || dirty} onClick={() => onSwitch(member)}>
                {member.active ? t.lock : t.unlock}
              </Button>
            </div>
          )}
        </form>
      </Sheet>
      {dialog}
    </>
  );
}
