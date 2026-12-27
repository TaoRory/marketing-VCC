"use client";

import { ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { targetRange } from "@/components/dashboard/format";
import { ActionAlert, ConfirmDialog, fieldProps, focusFirstError, useAction, useDiscard } from "@/components/posts/form";
import { useToast } from "@/components/posts/toast-provider";
import {
  Badge, Button, ChannelMark, Checkbox, EmptyState, Field, Input, SegmentedControl, Select, Sheet, TableShell, Textarea,
} from "@/components/ui";
import { vi } from "@/content/vi";
import {
  CHANNEL_KINDS, LANGUAGES, PRODUCTS, TARGET_PERIODS, type ChannelView,
} from "@/domain/types";
import { checkPublishedUrl } from "@/domain/workflow";
import { updateChannelAction } from "@/server/actions";
import { ConflictNotice } from "./conflict-notice";
import { pick, useEditForm } from "./use-edit-form";

const t = vi.channels;
const FORM = "channel-form";

const targetText = (c: ChannelView) =>
  c.targetPeriod === "none" || c.targetMax === 0
    ? vi.dashboard.noTarget
    : t.targetText(targetRange(c.targetMin, c.targetMax), vi.targetPeriod[c.targetPeriod].toLocaleLowerCase("vi"));

function ActiveBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? "success" : "neutral"} className="whitespace-nowrap">{active ? vi.common.active : vi.common.inactive}</Badge>;
}

function ChannelName({ channel }: { channel: ChannelView }) {
  return (
    <span className="grid justify-items-start gap-0.5">
      <ChannelMark kind={channel.kind} label={channel.name} className="font-semibold!" />
      {channel.url && (
        <a href={channel.url} target="_blank" rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-meta max-md:min-h-11 max-md:min-w-11 wrap-anywhere underline underline-offset-2">
          {channel.url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}
          <ExternalLink size={12} className="shrink-0" aria-hidden />
        </a>
      )}
    </span>
  );
}

export function ChannelManager({ channels }: { channels: ChannelView[] }) {
  const [filter, setFilter] = useState<"all" | "active" | "inactive">("all");
  // Giữ id chứ không giữ bản cũ, để form nhận được dữ liệu mới sau khi tải lại.
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = channels.find(c => c.id === editingId);
  const shown = channels.filter(c => filter === "all" || c.active === (filter === "active"));
  const edit = (channel: ChannelView) => (
    <Button variant="secondary" onClick={() => setEditingId(channel.id)}>
      {vi.common.edit}<span className="sr-only">: {channel.name}</span>
    </Button>
  );

  if (channels.length === 0) return <EmptyState title={t.empty} />;
  return (
    <div className="grid gap-4">
      <SegmentedControl label={vi.common.status} value={filter} onChange={setFilter} className="justify-self-start"
        options={[
          { value: "all", label: vi.common.all },
          { value: "active", label: vi.common.active },
          { value: "inactive", label: vi.common.inactive },
        ]} />
      {shown.length === 0 && <EmptyState title={t.empty} />}
      {shown.length > 0 && (
        <>
          <TableShell label={t.title} wrapperClassName="hidden md:block">
            <thead>
              <tr>
                <th scope="col">{t.name}</th>
                <th scope="col" className="hidden xl:table-cell">{t.kind}</th>
                <th scope="col">{vi.common.language}</th>
                <th scope="col" className="hidden xl:table-cell">{vi.common.product}</th>
                <th scope="col">{vi.dashboard.target}</th>
                <th scope="col">{vi.common.status}</th>
                <th scope="col"><span className="sr-only">{vi.common.actions}</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map(c => (
                <tr key={c.id}>
                  <td>
                    <ChannelName channel={c} />
                    <span className="text-meta text-muted xl:hidden">{vi.channelKind[c.kind]}</span>
                  </td>
                  <td className="hidden xl:table-cell">{vi.channelKind[c.kind]}</td>
                  <td className="whitespace-nowrap">
                    {vi.language[c.language]}
                    <span className="block text-meta text-muted xl:hidden">{vi.product[c.product]}</span>
                  </td>
                  <td className="hidden xl:table-cell">{vi.product[c.product]}</td>
                  <td>{targetText(c)}</td>
                  <td><ActiveBadge active={c.active} /></td>
                  <td className="text-right">{edit(c)}</td>
                </tr>
              ))}
            </tbody>
          </TableShell>
          <ul className="ui-list md:hidden">
            {shown.map(c => (
              <li key={c.id} className="grid gap-1.5 py-3">
                <div className="flex items-start justify-between gap-3">
                  <ChannelName channel={c} /><span className="shrink-0"><ActiveBadge active={c.active} /></span>
                </div>
                <p className="text-muted">{vi.channelKind[c.kind]}, {vi.language[c.language]}. {vi.product[c.product]}</p>
                <div className="flex items-center justify-between gap-3"><p>{targetText(c)}</p>{edit(c)}</div>
              </li>
            ))}
          </ul>
        </>
      )}
      {editing && <ChannelSheet key={editing.id} channel={editing} onClose={() => setEditingId(null)} />}
    </div>
  );
}

const toForm = (c: ChannelView) => ({
  name: c.name, kind: c.kind, url: c.url ?? "", language: c.language, product: c.product,
  targetPeriod: c.targetPeriod, targetMin: String(c.targetMin), targetMax: String(c.targetMax),
  note: c.note ?? "", active: c.active,
});
type Form = ReturnType<typeof toForm>;

const count = (s: string) => (/^\d{1,4}$/.test(s.trim()) && Number(s) <= 1000 ? Number(s) : null);

/** Giá trị gửi lên máy chủ. Không đặt mục tiêu thì hai số về 0, giống luật ở máy chủ. */
function toValues(f: Form) {
  const none = f.targetPeriod === "none";
  return {
    name: f.name.trim(), kind: f.kind, url: f.url.trim() || null, language: f.language, product: f.product,
    targetPeriod: f.targetPeriod, targetMin: none ? 0 : Number(f.targetMin), targetMax: none ? 0 : Number(f.targetMax),
    note: f.note.trim() ? f.note : null, active: f.active,
  };
}

const show: { [K in keyof Form]: { label: string; text: (f: Form) => string } } = {
  name: { label: t.name, text: f => f.name },
  kind: { label: t.kind, text: f => vi.channelKind[f.kind] },
  url: { label: t.url, text: f => f.url },
  language: { label: vi.common.language, text: f => vi.language[f.language] },
  product: { label: vi.common.product, text: f => vi.product[f.product] },
  targetPeriod: { label: t.targetPeriod, text: f => vi.targetPeriod[f.targetPeriod] },
  targetMin: { label: t.targetMin, text: f => f.targetMin },
  targetMax: { label: t.targetMax, text: f => f.targetMax },
  note: { label: vi.common.note, text: f => f.note },
  active: { label: vi.common.status, text: f => (f.active ? vi.common.active : vi.common.inactive) },
};

function validate(f: Form): Partial<Record<keyof Form, string>> {
  const errors: Partial<Record<keyof Form, string>> = {};
  if (!f.name.trim()) errors.name = t.nameRequired;
  if (f.url.trim() && checkPublishedUrl(f.url)) errors.url = vi.errors.invalid_url;
  if (f.targetPeriod !== "none") {
    const min = count(f.targetMin);
    const max = count(f.targetMax);
    if (min === null) errors.targetMin = t.numberInvalid;
    if (max === null) errors.targetMax = t.numberInvalid;
    if (min !== null && max !== null && min > max) errors.targetMax = t.maxBelowMin;
  }
  return errors;
}

function ChannelSheet({ channel, onClose }: { channel: ChannelView; onClose: () => void }) {
  const toast = useToast();
  const { pending, error, run } = useAction();
  const form = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const { f, base, changed, overlaps, set: patch, awaitLatest } = useEditForm(useMemo(() => toForm(channel), [channel]));
  const [checked, setChecked] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { requestClose, dialog } = useDiscard(changed.length > 0, onClose);
  const errors = checked ? validate(f) : {};

  const set = <K extends keyof Form>(key: K, value: Form[K]) => patch({ [key]: value } as Partial<Form>);
  const input = (key: "name" | "url" | "targetMin" | "targetMax" | "note") => ({
    value: f[key],
    onChange: (e: { target: { value: string } }) => set(key, e.target.value),
  });

  function save() {
    setConfirming(false);
    // Chỉ gửi trường thật sự đổi, kèm giá trị người dùng đã thấy, để không ghi đè việc người khác vừa sửa.
    const next = toValues(f);
    const seen = toValues(base);
    const keys = (Object.keys(next) as (keyof typeof next)[]).filter(key => next[key] !== seen[key]);
    if (keys.length === 0) return onClose();
    run(
      async () => {
        const result = await updateChannelAction(channel.id, pick(next, keys), pick(seen, keys));
        if (!result.ok && result.error === "conflict") {
          awaitLatest();
          router.refresh();
        }
        return result;
      },
      () => { toast(t.saved); onClose(); },
    );
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (Object.keys(validate(f)).length > 0) return focusFirstError(form.current);
    if (base.active && !f.active) return setConfirming(true);
    save();
  }

  return (
    <>
      <Sheet open title={t.edit} closeLabel={vi.common.close} onClose={() => { if (!pending) requestClose(); }}
        footer={<>
          <Button variant="secondary" disabled={pending} onClick={requestClose}>{vi.common.cancel}</Button>
          <Button type="submit" form={FORM} busy={pending}>{pending ? vi.common.saving : vi.common.save}</Button>
        </>}>
        <form id={FORM} ref={form} noValidate onSubmit={submit} className="grid gap-4">
          <Field htmlFor="channel-name" label={t.name} error={errors.name}>
            <Input {...fieldProps("channel-name", errors.name)} {...input("name")} required maxLength={100} />
          </Field>
          <Field htmlFor="channel-url" label={t.url} hint={vi.common.optional} error={errors.url}>
            <Input {...fieldProps("channel-url", errors.url, true)} {...input("url")} type="url" maxLength={500}
              placeholder={vi.post.urlPlaceholder} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field htmlFor="channel-kind" label={t.kind}>
              <Select id="channel-kind" value={f.kind} onChange={e => set("kind", e.target.value as Form["kind"])}>
                {CHANNEL_KINDS.map(k => <option key={k} value={k}>{vi.channelKind[k]}</option>)}
              </Select>
            </Field>
            <Field htmlFor="channel-language" label={vi.common.language}>
              <Select id="channel-language" value={f.language} onChange={e => set("language", e.target.value as Form["language"])}>
                {LANGUAGES.map(l => <option key={l} value={l}>{vi.language[l]}</option>)}
              </Select>
            </Field>
          </div>
          <Field htmlFor="channel-product" label={vi.common.product}>
            <Select id="channel-product" value={f.product} onChange={e => set("product", e.target.value as Form["product"])}>
              {PRODUCTS.map(p => <option key={p} value={p}>{vi.product[p]}</option>)}
            </Select>
          </Field>
          <fieldset className="grid gap-4 border-t border-line pt-4">
            <legend className="sr-only">{t.target}</legend>
            <Field htmlFor="channel-period" label={t.targetPeriod} hint={t.targetHint}>
              <Select {...fieldProps("channel-period", undefined, true)} value={f.targetPeriod}
                onChange={e => set("targetPeriod", e.target.value as Form["targetPeriod"])}>
                {TARGET_PERIODS.map(p => <option key={p} value={p}>{vi.targetPeriod[p]}</option>)}
              </Select>
            </Field>
            {f.targetPeriod !== "none" && (
              <div className="grid grid-cols-2 items-start gap-4">
                <Field htmlFor="channel-min" label={t.targetMin} error={errors.targetMin}>
                  <Input {...fieldProps("channel-min", errors.targetMin)} {...input("targetMin")} inputMode="numeric" />
                </Field>
                <Field htmlFor="channel-max" label={t.targetMax} error={errors.targetMax}>
                  <Input {...fieldProps("channel-max", errors.targetMax)} {...input("targetMax")} inputMode="numeric" />
                </Field>
              </div>
            )}
          </fieldset>
          <Field htmlFor="channel-note" label={vi.common.note} hint={vi.common.optional}>
            <Textarea {...fieldProps("channel-note", undefined, true)} {...input("note")} rows={3} maxLength={2000} />
          </Field>
          <Checkbox label={vi.common.active} checked={f.active} onChange={e => set("active", e.target.checked)} />
          {error?.code === "conflict"
            ? <ConflictNotice overlaps={overlaps.map(key => ({ label: show[key].label, value: show[key].text(base) }))} />
            : <ActionAlert error={error} />}
        </form>
      </Sheet>
      {dialog}
      {confirming && (
        <ConfirmDialog title={t.deactivateConfirm(channel.name)} confirm={t.deactivate} danger
          onConfirm={save} onClose={() => setConfirming(false)}>
          <p>{t.deactivateHint}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
