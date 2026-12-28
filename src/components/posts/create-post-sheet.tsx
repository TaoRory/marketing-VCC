"use client";

import { useRef, useState } from "react";
import { Button, Checkbox, Field, Input, Select, Sheet, Textarea } from "@/components/ui";
import { AssetPicker } from "@/components/library/asset-picker";
import { FileList, MAX_FILES, badAssetIds } from "@/components/library/asset";
import { vi } from "@/content/vi";
import { PILLARS, PRODUCTS, type AssetView, type ChannelView, type MemberView, type Pillar, type Product } from "@/domain/types";
import { createPostsAction } from "@/server/actions";
import { ActionAlert, DateTimeFields, Disclosure, fieldError, fieldProps, focusFirstError, useAction, useDiscard } from "./form";
import { fullDateTime, toIso } from "./format";

type When = { date: string; time: string };

export type CreatePostSheetProps = {
  /** Kênh đang hoạt động. */
  channels: ChannelView[];
  /** Thành viên đang hoạt động. */
  members: MemberView[];
  /** Tệp đính kèm do nơi gọi giữ, để kho tư liệu không mất lựa chọn khi đóng. */
  assets: AssetView[];
  onAssetsChange: (assets: AssetView[]) => void;
  defaultDate: string;
  defaultChannelId?: string;
  onClose: () => void;
  onCreated: (ids: string[], firstDate: string) => void;
};

/** Tạo bài: một lần nhập, mỗi kênh một bài. */
export function CreatePostSheet({
  channels, members, assets, onAssetsChange, defaultDate, defaultChannelId, onClose, onCreated,
}: CreatePostSheetProps) {
  const form = useRef<HTMLFormElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [channelIds, setChannelIds] = useState<string[]>(defaultChannelId ? [defaultChannelId] : []);
  const [when, setWhen] = useState<When>({ date: defaultDate, time: "09:00" });
  const [custom, setCustom] = useState(false);
  const [times, setTimes] = useState<Record<string, When>>({});
  const [assigneeId, setAssigneeId] = useState("");
  const [pillar, setPillar] = useState<Pillar | "">("");
  const [productChoice, setProduct] = useState<Product | null>(null);
  const [brief, setBrief] = useState("");
  const [caption, setCaption] = useState("");
  const [important, setImportant] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [picking, setPicking] = useState(false);
  const [now] = useState(() => Date.now());
  const { pending, error, run } = useAction();

  const chosen = channels.filter((c) => channelIds.includes(c.id));
  // Dịch vụ gợi ý theo kênh đầu tiên cho tới khi người dùng tự chọn.
  const product = productChoice ?? chosen[0]?.product ?? "both";
  const timeOf = (id: string) => (custom ? times[id] ?? when : when);
  const targets = chosen.map((c) => ({ channel: c, iso: toIso(timeOf(c.id).date, timeOf(c.id).time) }));
  const bad = badAssetIds(error?.fields);
  const missing = assets.filter((a) => a.missing || bad.has(a.id));

  const local = {
    title: !title.trim() || title.trim().length > 300,
    channels: chosen.length === 0,
    pillar: !pillar,
    scheduledAt: targets.some((t) => !t.iso) || (chosen.length === 0 && !toIso(when.date, when.time)),
    brief: brief.length > 5000,
    caption: caption.length > 20000,
  };
  const err = (key: keyof typeof local) =>
    (submitted && local[key] ? vi.post.fieldErrors[key] : undefined) ?? fieldError(error, key);
  const targetCodes = Object.entries(error?.fields ?? {}).filter(([k]) => /^targets\.\d+\.channelId$/.test(k)).flatMap(([, v]) => v);
  const targetError = targetCodes.length === 0 ? undefined
    : targetCodes.includes("duplicate") ? vi.post.duplicateChannel : vi.post.fieldErrors.channelId;

  const dirty = Boolean(title || brief || caption || assigneeId || pillar || important || channelIds.length > (defaultChannelId ? 1 : 0));
  const discard = useDiscard(dirty, onClose);

  function submit() {
    setSubmitted(true);
    if (Object.values(local).some(Boolean) || missing.length > 0 || assets.length > MAX_FILES || !pillar) {
      focusFirstError(form.current);
      return;
    }
    run(
      () => createPostsAction({
        title, brief, caption, pillar, product, important,
        assigneeId: assigneeId || null,
        assetIds: assets.map((a) => a.id),
        targets: targets.map((t) => ({ channelId: t.channel.id, scheduledAt: t.iso! })),
      }),
      ({ ids }) => onCreated(ids, timeOf(chosen[0].id).date),
    );
  }

  const past = targets.some((t) => t.iso && new Date(t.iso).getTime() < now);
  return (
    <Sheet open onClose={discard.requestClose} title={vi.post.create} closeLabel={vi.common.close} initialFocusRef={titleRef}
      footer={
        <>
          <span role="status" className="mr-auto font-medium">{vi.post.willCreate(chosen.length)}</span>
          <Button variant="secondary" onClick={discard.requestClose}>{vi.common.back}</Button>
          <Button type="submit" form="create-post" busy={pending}>
            {pending ? vi.common.saving : vi.post.createCount(chosen.length)}
          </Button>
        </>
      }>
      <form id="create-post" ref={form} noValidate className="grid gap-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <Field htmlFor="new-title" label={vi.post.titleLabel} error={err("title")}>
          <Input {...fieldProps("new-title", err("title"))} ref={titleRef} value={title} maxLength={300} required
            placeholder={vi.post.titlePlaceholder} onChange={(e) => setTitle(e.target.value)} />
        </Field>

        <fieldset aria-describedby="new-channels-hint" className="grid gap-1.5">
          <legend className="mb-1.5 font-medium">{vi.post.channels}</legend>
          <div className="grid gap-x-4 rounded-ui border border-control px-3 py-1 sm:grid-cols-2">
            {channels.map((c) => (
              <Checkbox key={c.id} checked={channelIds.includes(c.id)} aria-invalid={err("channels") ? true : undefined}
                onChange={(e) => setChannelIds((ids) => (e.target.checked ? [...ids, c.id] : ids.filter((id) => id !== c.id)))}
                label={<span className="wrap-anywhere">{c.name} <span className="text-meta text-muted">{vi.language[c.language]}</span></span>} />
            ))}
          </div>
          <p id="new-channels-hint" className="text-meta text-muted">{vi.post.targetsHint}</p>
          {(err("channels") ?? targetError) && <p role="alert" className="text-danger">{err("channels") ?? targetError}</p>}
        </fieldset>

        <DateTimeFields id="new-when" date={when.date} time={when.time} onChange={setWhen}
          labels={{ date: vi.post.date, time: vi.post.time }} hint={past ? vi.post.pastSchedule : vi.common.timezone}
          error={custom && chosen.length > 0 ? undefined : err("scheduledAt")} />
        {chosen.length > 1 && (
          <Checkbox checked={custom} onChange={(e) => setCustom(e.target.checked)} label={vi.post.customTime} />
        )}
        {custom && chosen.map((c) => (
          <fieldset key={c.id} className="border-l-2 border-line pl-3">
            <legend className="float-left mb-1.5 w-full font-semibold">{c.name}</legend>
            <DateTimeFields id={`new-when-${c.id}`} {...timeOf(c.id)}
              onChange={(value) => setTimes((t) => ({ ...t, [c.id]: value }))}
              labels={{ date: vi.common.date, time: vi.common.time }}
              error={submitted && !toIso(timeOf(c.id).date, timeOf(c.id).time) ? vi.post.fieldErrors.scheduledAt : undefined} />
          </fieldset>
        ))}

        <Field htmlFor="new-assignee" label={vi.common.assignee} hint={vi.post.assigneeHint} error={fieldError(error, "assigneeId")}>
          <Select {...fieldProps("new-assignee", fieldError(error, "assigneeId"), true)} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
            <option value="">{vi.common.unassigned}</option>
            {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </Select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field htmlFor="new-pillar" label={vi.common.pillar} error={err("pillar")}>
            <Select {...fieldProps("new-pillar", err("pillar"))} required value={pillar}
              onChange={(e) => setPillar(PILLARS.find((p) => p === e.target.value) ?? "")}>
              <option value="">{vi.post.choosePillar}</option>
              {PILLARS.map((p) => <option key={p} value={p}>{vi.pillar[p]}</option>)}
            </Select>
          </Field>
          <Field htmlFor="new-product" label={vi.common.product}>
            <Select id="new-product" value={product} onChange={(e) => setProduct(PRODUCTS.find((p) => p === e.target.value) ?? null)}>
              {PRODUCTS.map((p) => <option key={p} value={p}>{vi.product[p]}</option>)}
            </Select>
          </Field>
        </div>

        <div>
          <Checkbox label={vi.post.importantLabel} aria-describedby="new-important-hint" checked={important}
            onChange={(e) => setImportant(e.target.checked)} />
          <p id="new-important-hint" className="text-meta text-muted">{vi.post.importantHint}</p>
        </div>

        <section aria-labelledby="new-media" className="grid gap-2">
          <div className="flex items-center justify-between gap-3">
            <h3 id="new-media" className="font-medium">{vi.post.media} ({assets.length})</h3>
            <Button variant="secondary" onClick={() => setPicking(true)}>{vi.post.addMedia}</Button>
          </div>
          {missing.length > 0 && (
            <div role="alert" className="grid justify-items-start gap-2 rounded-ui bg-danger-soft p-3 text-danger">
              <p>{vi.library.badFiles(missing.length)}</p>
              <Button variant="secondary" onClick={() => onAssetsChange(assets.filter((a) => !missing.includes(a)))}>{vi.library.removeBad}</Button>
            </div>
          )}
          {assets.length > MAX_FILES && <p role="alert" className="text-danger">{vi.library.maxFiles(MAX_FILES)}</p>}
          {assets.length > 0
            ? <FileList assets={assets} badIds={bad} onRemove={(id) => onAssetsChange(assets.filter((a) => a.id !== id))} />
            : <p className="text-muted">{vi.post.noMedia}</p>}
        </section>

        <Disclosure label={vi.post.moreFields} open={Boolean(err("brief") || err("caption")) || undefined}>
          <div className="grid gap-4 pt-2">
            <Field htmlFor="new-brief" label={vi.post.brief} hint={vi.post.briefHint} error={err("brief")}>
              <Textarea {...fieldProps("new-brief", err("brief"), true)} rows={4} value={brief} onChange={(e) => setBrief(e.target.value)} />
            </Field>
            <Field htmlFor="new-caption" label={vi.post.caption} error={err("caption")}>
              <Textarea {...fieldProps("new-caption", err("caption"))} rows={6} value={caption}
                placeholder={vi.post.captionPlaceholder} onChange={(e) => setCaption(e.target.value)} />
            </Field>
          </div>
        </Disclosure>

        {targets.length > 0 && (
          <section aria-labelledby="new-summary" className="grid gap-1 border-t border-line pt-4">
            <h3 id="new-summary" className="font-medium">{vi.post.summary}</h3>
            <ul className="grid gap-1">
              {targets.map((t) => (
                <li key={t.channel.id} className="flex flex-wrap justify-between gap-x-3">
                  <span>{t.channel.name} · {vi.language[t.channel.language]}</span>
                  <span>{t.iso ? fullDateTime(new Date(t.iso)) : vi.common.noData}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <ActionAlert error={error} message={missing.length ? vi.library.badFiles(missing.length) : undefined} />
      </form>
      {picking && (
        <AssetPicker attached={assets} onClose={() => setPicking(false)}
          onAdd={(added) => { onAssetsChange([...assets, ...added]); setPicking(false); }} />
      )}
      {discard.dialog}
    </Sheet>
  );
}
