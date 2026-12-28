"use client";

import { ChevronLeft, Copy, Download, ExternalLink, Eye, Pencil, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AssetPicker } from "@/components/library/asset-picker";
import { AssetPreview, AssetThumb, MissingBadge, assetMeta } from "@/components/library/asset";
import { Button, ChannelMark, Dialog, Field, IconButton, StatusBadge, Textarea } from "@/components/ui";
import { vi } from "@/content/vi";
import type { Actor, AssetView, ChannelView, MemberView, PostEventView, PostStatus, PostView, Result } from "@/domain/types";
import { vnDate, vnTime, weekStartOf } from "@/domain/week";
import { allowedTransitions, canEdit, isAssignee, needsCarefulReview } from "@/domain/workflow";
import { correctPublishedAction, recordPublishedAction, revertPublishedAction, transitionPostAction, updatePostAction } from "@/server/actions";
import { EditPostSheet } from "./edit-post-sheet";
import { ActionAlert, ConfirmDialog, Disclosure, fieldProps, useAction, vnNow, type ActionError } from "./form";
import { buildQuery, fullDateTime, postHref } from "./format";
import { AssigneeName, PostBadges } from "./post-card";
import { PublishForm, type PublishInput } from "./publish-form";
import { useSessionValue } from "./session-store";
import { useToast } from "./toast-provider";

export type PostDetailProps = {
  actor: Actor;
  post: PostView;
  events: PostEventView[];
  siblings: PostView[];
  channels: ChannelView[];
  members: MemberView[];
  from: string | null;
  /** Ngày giờ VN lúc máy chủ dựng trang. */
  now: { date: string; time: string };
};

type DialogName = "edit" | "assign" | "note" | "submit" | "approve" | "cancel" | "restore" | "early" | "correct" | "revert" | "media";

const linkButton = "ui-target inline-flex items-center justify-center gap-2 rounded-ui border border-brand bg-surface px-3 py-1.5 font-semibold text-brand hover:bg-brand-soft";

/** Bản nháp nội dung, giữ trong tab khi chuyển trang; `base` là bản đã lưu lúc bắt đầu sửa. */
function useCaptionDraft(actor: Actor, post: PostView) {
  const [raw, setRaw] = useSessionValue(`vcc-draft:${actor.id}:${post.id}`);
  const saved = post.caption ?? "";
  let draft: { text: string; base: string } | null = null;
  try {
    const value = raw ? JSON.parse(raw) : null;
    if (typeof value?.text === "string" && typeof value?.base === "string") draft = value;
  } catch {
    // Bản nháp hỏng thì bỏ qua.
  }
  const dirty = draft !== null && draft.text !== saved;
  return {
    text: dirty ? draft!.text : saved,
    saved,
    dirty,
    /** Bản đã lưu đã khác so với lúc bắt đầu sửa. */
    changed: dirty && draft!.base !== saved,
    write: (text: string) =>
      setRaw(text === saved ? null : JSON.stringify({ text, base: dirty ? draft!.base : saved })),
    keepMine: () => setRaw(JSON.stringify({ text: draft!.text, base: saved })),
    clear: () => setRaw(null),
  };
}

export function PostDetail({ actor, post, events, siblings, channels, members, from, now }: PostDetailProps) {
  const admin = actor.role === "admin";
  const toast = useToast();
  const edit = canEdit(actor, post);
  const canCaption = edit.fields.includes("caption");
  const canMedia = edit.fields.includes("assetIds");
  const can = new Set<PostStatus>(allowedTransitions(actor, post));
  const draft = useCaptionDraft(actor, post);
  const step = useAction();
  const captionSave = useAction();
  const media = useAction();
  const publish = useAction();
  // Mỗi lệnh ghi dựa trên version đang thấy: lệnh trước chưa xong mà ghi tiếp thì tự xung đột với chính mình.
  const busy = step.pending || captionSave.pending || media.pending || publish.pending;
  const [dialog, setDialog] = useState<DialogName | null>(null);
  const [preview, setPreview] = useState<AssetView | null>(null);
  const captionRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!draft.dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [draft.dirty]);

  const backHref = from ?? buildQuery("/plan", { week: weekStartOf(post.scheduledAt) });
  const tooLong = draft.text.length > 20000;

  /** Lưu nội dung đang sửa rồi mới chuyển bước, nối bằng version vừa trả về. */
  async function withSavedCaption(next: (version: number) => Promise<Result<PostView>>): Promise<Result<PostView>> {
    if (!draft.dirty || !canCaption) return next(post.version);
    const saved = await updatePostAction(post.id, post.version, { caption: draft.text });
    if (!saved.ok) return saved;
    draft.clear();
    return next(saved.data.version);
  }
  const blocked = canCaption && (draft.changed || tooLong);

  function transition(to: PostStatus, noteText?: string) {
    const go = (version: number) => transitionPostAction(post.id, version, to, noteText);
    step.run(() => (to === "cancelled" ? go(post.version) : withSavedCaption(go)), () => {
      setDialog(null);
      toast(vi.post.toasts[to]);
      if (to === "in_progress") captionRef.current?.focus();
    });
  }
  const record = (input: PublishInput) =>
    publish.run(() => withSavedCaption((version) => recordPublishedAction(post.id, version, input)), () => {
      setDialog(null);
      toast(vi.post.toasts.published);
    });
  const saveMedia = (assetIds: string[], done?: () => void) =>
    media.run(() => updatePostAction(post.id, post.version, { assetIds }), () => {
      done?.();
      toast(vi.post.mediaSaved);
    });
  const open = (name: DialogName) => {
    step.setError(null);
    publish.setError(null);
    media.setError(null);
    setDialog(name);
  };
  const close = () => setDialog(null);

  const stepError = <ActionAlert error={step.error} onReload={() => step.setError(null)} />;
  const missingCount = post.media.filter((a) => a.missing).length;
  const savesFirst = draft.dirty && canCaption && <p className="text-meta text-muted">{vi.post.savesFirst}</p>;

  const act = (to: PostStatus, label: string = vi.post.actions[to], variant: "primary" | "secondary" = "primary") =>
    can.has(to) && (
      <Button variant={variant} className="w-full" disabled={blocked || busy} busy={step.pending}
        onClick={() => {
          if (to === "in_review") open("submit");
          else if (to === "approved") open("approve");
          else if (to === "changes_requested") open("note");
          else if (to === "planned") open("restore");
          else transition(to);
        }}>
        {label}
      </Button>
    );

  /** Việc cần làm ngay, theo trạng thái và quyền của người đang xem. */
  function nextStep(): ReactNode {
    const mine = admin || isAssignee(actor, post);
    const holder = post.assignee ? vi.post.heldBy(post.assignee.name) : vi.post.noHolder;
    let main: ReactNode;
    switch (post.status) {
      case "planned":
        main = !post.assignee && admin
          ? <><p>{vi.post.needAssignee}</p><Button className="w-full" onClick={() => open("assign")}>{vi.plan.assign}</Button></>
          : mine ? <><p>{vi.post.startHint}</p>{act("in_progress")}</> : <p>{holder}</p>;
        break;
      case "in_progress":
        main = mine ? <><p>{vi.post.workHint}</p>{act("in_review")}</> : <p>{holder}</p>;
        break;
      case "changes_requested":
        main = mine
          ? <><p>{vi.post.changesHint}</p>{act("in_review", vi.post.resubmit)}{act("in_progress", vi.post.resume, "secondary")}</>
          : <p>{holder}</p>;
        break;
      case "in_review":
        main = admin
          ? <><p>{vi.post.reviewHint}</p>{act("approved")}{act("changes_requested", undefined, "secondary")}</>
          : <p>{isAssignee(actor, post) ? vi.post.reviewLocked : holder}</p>;
        break;
      case "approved":
        main = can.has("published") ? (
          <>
            <p>{vi.post.publishHint}</p>
            {post.channel.url && (
              <a href={post.channel.url} target="_blank" rel="noreferrer" className={linkButton}>
                <ExternalLink size={16} aria-hidden />{vi.post.openChannel(post.channel.name)}
              </a>
            )}
            <PublishForm id="publish" kind={post.channel.kind} confirm initial={{ url: "", ...now }} submitLabel={vi.post.publish}
              pending={busy} error={dialog ? null : publish.error} onSubmit={record} />
            {act("changes_requested", undefined, "secondary")}
          </>
        ) : <p>{holder}</p>;
        break;
      case "published":
        main = (
          <>
            {post.publishedUrl && /^https?:\/\//i.test(post.publishedUrl) && (
              <a href={post.publishedUrl} target="_blank" rel="noreferrer"
                className="ui-target inline-flex items-center justify-center gap-2 rounded-ui bg-brand px-3 py-1.5 font-semibold text-on-brand hover:bg-brand-hover">
                <ExternalLink size={16} aria-hidden />{vi.common.openPublished}
              </a>
            )}
            <dl className="grid gap-1">
              <div><dt className="text-meta text-muted">{vi.common.publishedAt}</dt><dd>{post.publishedAt && fullDateTime(post.publishedAt)}</dd></div>
              {post.publishedUrl && (
                <div><dt className="text-meta text-muted">{vi.common.publishedUrl}</dt><dd className="wrap-anywhere">{post.publishedUrl}</dd></div>
              )}
              <div><dt className="text-meta text-muted">{vi.post.publishedBy}</dt><dd>{post.publishedBy?.name ?? vi.common.system}</dd></div>
            </dl>
            {admin
              ? (
                <>
                  <Button variant="secondary" className="w-full" onClick={() => open("correct")}>{vi.post.correct}</Button>
                  <Disclosure label={vi.post.moreActions}>
                    <Button variant="danger" className="w-full" onClick={() => open("revert")}>{vi.post.revert}</Button>
                  </Disclosure>
                </>
              )
              : <p className="text-muted">{vi.post.publishedHint}</p>}
          </>
        );
        break;
      case "cancelled":
        main = <><p>{vi.post.cancelledHint}</p>{act("planned", undefined, "secondary")}</>;
        break;
    }
    const early = admin && post.status !== "approved" && can.has("published");
    return (
      <>
        {main}
        {!mine && <p className="text-muted">{vi.post.readOnly}</p>}
        {blocked ? <p className="text-warning">{tooLong ? vi.post.fieldErrors.caption : vi.post.captionChanged}</p> : !dialog && savesFirst}
        {!dialog && stepError}
        {(early || can.has("cancelled")) && (
          <Disclosure label={vi.post.moreActions}>
            <div className="grid gap-2 pt-1">
              {early && <Button variant="secondary" className="whitespace-normal!" disabled={blocked} onClick={() => open("early")}>{vi.post.publishEarly}</Button>}
              {can.has("cancelled") && <Button variant="danger" onClick={() => open("cancel")}>{vi.post.actions.cancelled}</Button>}
            </div>
          </Disclosure>
        )}
      </>
    );
  }

  return (
    <div className="grid gap-6">
      <header className="grid gap-3">
        <Link href={backHref} className="ui-target inline-flex items-center gap-1 justify-self-start font-medium text-brand hover:underline">
          <ChevronLeft size={18} aria-hidden />{vi.common.back}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 flex-1 basis-72 wrap-anywhere">{post.title}</h1>
          {edit.fields.includes("title") && (
            <Button variant="secondary" onClick={() => open("edit")}><Pencil size={16} aria-hidden />{vi.common.edit}</Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <PostBadges post={post} />
          <ChannelMark kind={post.channel.kind} label={post.channel.name} />
          <span><span className="text-muted">{vi.common.scheduledAt}: </span>{fullDateTime(post.scheduledAt)}</span>
          <AssigneeName post={post} />
        </div>
      </header>

      <div className="grid gap-4 min-[60rem]:grid-cols-[minmax(0,1fr)_20rem] min-[60rem]:grid-rows-[auto_auto_1fr] xl:grid-cols-[minmax(0,1fr)_24rem]">
        <section id="next-step" aria-labelledby="next-step-title" tabIndex={-1}
          className="ui-card grid scroll-mt-20! content-start gap-3 p-4 min-[60rem]:col-start-2 md:p-6">
          <h2 id="next-step-title">{vi.post.nextStep}</h2>
          {nextStep()}
        </section>

        <div className="grid min-w-0 content-start gap-4 min-[60rem]:col-start-1 min-[60rem]:row-span-2 min-[60rem]:row-start-1">
          {needsCarefulReview(post) && (
            <section aria-labelledby="important-note" className="rounded-panel border border-danger bg-danger-soft px-4 py-3 text-danger md:px-6">
              <h2 id="important-note" className="text-body">{vi.post.importantLabel}</h2>
              <p className="text-ink">{vi.post.importantReview}</p>
            </section>
          )}
          {post.reviewNote && post.status !== "published" && (
            <section aria-labelledby="review-note" className="rounded-panel border border-warning bg-warning-soft px-4 py-3 text-warning md:px-6">
              <h2 id="review-note" className="text-body">{vi.post.reviewNote}</h2>
              <p className="whitespace-pre-wrap wrap-anywhere text-ink">{post.reviewNote}</p>
            </section>
          )}
          <section aria-labelledby="brief" className="ui-card p-4 md:p-6 grid gap-2">
            <h2 id="brief">{vi.post.brief}</h2>
            <p className={`max-w-prose whitespace-pre-wrap wrap-anywhere ${post.brief ? "" : "text-muted"}`}>{post.brief ?? vi.post.noBrief}</p>
          </section>
          <CaptionSection draft={draft} editable={canCaption} approved={post.status === "approved"} tooLong={tooLong} textRef={captionRef}
            pending={captionSave.pending} locked={busy} error={captionSave.error} onReload={() => captionSave.setError(null)}
            onSave={() => captionSave.run(() => updatePostAction(post.id, post.version, { caption: draft.text }), () => {
              draft.clear();
              toast(vi.post.saved);
            })} />
          <section aria-labelledby="media" className="ui-card p-4 md:p-6 grid gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 id="media">{vi.post.media} ({post.media.length})</h2>
              {canMedia && <Button variant="secondary" onClick={() => open("media")}>{vi.post.addMedia}</Button>}
            </div>
            {missingCount > 0 && (
              <p role="note" className="rounded-ui bg-warning-soft px-3 py-2 text-warning">
                {vi.post.missingMedia(missingCount)} {vi.library.missingHint}
              </p>
            )}
            {dialog !== "media" && <ActionAlert error={media.error} onReload={() => media.setError(null)} />}
            {post.media.length === 0 && <p className="text-muted">{vi.post.noMedia}</p>}
            {/* Ảnh hiện to, không cắt, để đọc được chữ trên ảnh khi duyệt mà không phải mở từng tệp. */}
            <ul className="grid gap-4 sm:grid-cols-2">
              {post.media.map((asset) => (
                <li key={asset.id} className="grid content-start gap-2">
                  <button type="button" onClick={() => setPreview(asset)} aria-label={vi.library.largePreview(asset.name)} className="rounded-ui">
                    {asset.kind === "image" ? <AssetThumb asset={asset} size="large" className="aspect-[4/5]!" /> : <AssetThumb asset={asset} />}
                  </button>
                  <div className="flex items-start gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 font-medium wrap-anywhere">{asset.name}</span>
                      <span className="text-meta text-muted">{assetMeta(asset)}</span>
                      {asset.missing && <span className="mt-1 flex"><MissingBadge /></span>}
                    </span>
                    <span className="ml-auto flex">
                      <IconButton label={vi.library.largePreview(asset.name)} onClick={() => setPreview(asset)}><Eye aria-hidden /></IconButton>
                      {!asset.missing && (
                        <a href={`/api/media/${asset.id}/download`} download aria-label={vi.library.downloadFile(asset.name)}
                          title={vi.library.downloadFile(asset.name)}
                          className="ui-target inline-flex items-center justify-center rounded-ui hover:bg-subtle"><Download size={18} aria-hidden /></a>
                      )}
                      {canMedia && (
                        <IconButton label={vi.post.removeMedia(asset.name)} disabled={busy}
                          onClick={() => saveMedia(post.media.filter((a) => a.id !== asset.id).map((a) => a.id))}><X aria-hidden /></IconButton>
                      )}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          {edit.any && <a href="#next-step" className={`${linkButton} min-[60rem]:hidden`}>{vi.post.goToNextStep}</a>}
        </div>

        <div className="grid content-start gap-4 min-[60rem]:col-start-2 min-[60rem]:row-span-2 min-[60rem]:row-start-2">
          <section aria-labelledby="info" className="ui-card p-4 md:p-6 grid gap-2">
            <h2 id="info">{vi.post.info}</h2>
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
              <dt className="text-muted">{vi.common.pillar}</dt><dd>{vi.pillar[post.pillar]}</dd>
              <dt className="text-muted">{vi.common.product}</dt><dd>{vi.product[post.product]}</dd>
              <dt className="text-muted">{vi.common.language}</dt><dd>{vi.language[post.language]}</dd>
            </dl>
          </section>
          {siblings.length > 0 && (
            <section aria-labelledby="siblings" className="ui-card p-4 md:p-6 grid gap-2">
              <h2 id="siblings">{vi.post.siblings}</h2>
              <ul className="ui-list">
                {siblings.map((p) => (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                    <Link href={postHref(p.id, from)} className="ui-target inline-flex items-center underline">
                      <ChannelMark kind={p.channel.kind} label={p.channel.name} />
                    </Link>
                    <span>{fullDateTime(p.scheduledAt)}</span>
                    <StatusBadge status={p.status} label={vi.status[p.status]} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <History events={events} />
      </div>

      {(dialog === "edit" || dialog === "assign") && (
        <EditPostSheet post={post} members={members} channels={dialog === "edit" ? channels : undefined} onClose={close} />
      )}
      {dialog === "submit" && (
        <ConfirmDialog title={vi.post.actions.in_review} confirm={vi.post.actions.in_review} busy={step.pending}
          onConfirm={() => transition("in_review")} onClose={close}>
          <p>{vi.post.submitConfirm}</p>{savesFirst}{stepError}
        </ConfirmDialog>
      )}
      {dialog === "approve" && (
        <ConfirmDialog title={vi.post.actions.approved} confirm={vi.post.actions.approved} busy={step.pending}
          onConfirm={() => transition("approved")} onClose={close}>
          <p>{vi.post.approveConfirm}</p>{savesFirst}{stepError}
        </ConfirmDialog>
      )}
      {dialog === "cancel" && (
        <ConfirmDialog title={vi.post.actions.cancelled} confirm={vi.post.actions.cancelled} danger busy={step.pending}
          onConfirm={() => transition("cancelled")} onClose={close}>
          <p>{vi.post.cancelConfirm(post.title)}</p><p className="text-muted">{vi.post.cancelHint}</p>{stepError}
        </ConfirmDialog>
      )}
      {dialog === "restore" && (
        <ConfirmDialog title={vi.post.actions.planned} confirm={vi.post.actions.planned} busy={step.pending}
          onConfirm={() => transition("planned")} onClose={close}>
          <p>{vi.post.restoreConfirm}</p>{stepError}
        </ConfirmDialog>
      )}
      {(dialog === "note" || dialog === "revert") && (
        <NoteDialog key={dialog} danger={dialog === "revert"} busy={step.pending} onClose={close}
          title={dialog === "revert" ? vi.post.revert : vi.post.actions.changes_requested}
          intro={dialog === "revert" ? vi.post.revertConfirm : undefined}
          label={dialog === "revert" ? vi.post.revertNote : vi.common.note}
          hint={dialog === "revert" ? vi.post.revertNoteHint : vi.post.noteHint}
          onSubmit={(note) => (dialog === "note" ? transition("changes_requested", note)
            : step.run(() => revertPublishedAction(post.id, post.version, note), () => {
              close();
              toast(vi.post.reverted);
            }))}>
          {savesFirst}{stepError}
        </NoteDialog>
      )}
      {dialog === "early" && (
        <Dialog open onClose={close} title={vi.post.publish} closeLabel={vi.common.close}>
          <div className="grid gap-4">
            <p className="rounded-ui bg-warning-soft px-3 py-2 text-warning">{vi.post.publishBypass}</p>
            <PublishForm id="early-publish" kind={post.channel.kind} initial={{ url: "", ...vnNow() }} submitLabel={vi.post.publish}
              pending={busy} error={publish.error} onSubmit={record} />
          </div>
        </Dialog>
      )}
      {dialog === "correct" && (
        <Dialog open onClose={close} title={vi.post.correct} closeLabel={vi.common.close}>
          <div className="grid gap-4">
            <p className="text-muted">{vi.post.correctHint}</p>
            <PublishForm id="correct-publish" kind={post.channel.kind} submitLabel={vi.common.save} pending={busy} error={publish.error}
              initial={{
                url: post.publishedUrl ?? "",
                date: post.publishedAt ? vnDate(post.publishedAt) : "",
                time: post.publishedAt ? vnTime(post.publishedAt) : "",
              }}
              onSubmit={(input) => publish.run(() => correctPublishedAction(post.id, post.version, input), () => {
                close();
                toast(vi.post.corrected);
              })} />
          </div>
        </Dialog>
      )}
      {dialog === "media" && (
        <AssetPicker attached={post.media} busy={busy} error={media.error} onClose={close}
          onAdd={(added) => saveMedia([...post.media, ...added].map((a) => a.id), close)} />
      )}
      {preview && <AssetPreview asset={preview} from={from ?? undefined} onClose={() => setPreview(null)} />}
    </div>
  );
}

/** Hộp thoại bắt buộc nhập ghi chú trước khi xác nhận. */
function NoteDialog({ title, intro, label, hint, danger, busy, onSubmit, onClose, children }: {
  title: string;
  intro?: string;
  label: string;
  hint: string;
  danger?: boolean;
  busy: boolean;
  onSubmit: (note: string) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [note, setNote] = useState("");
  const [wrong, setWrong] = useState(false);
  return (
    <Dialog open onClose={onClose} title={title} closeLabel={vi.common.close} initialFocusRef={ref}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{vi.common.back}</Button>
          <Button type="submit" form="note-form" variant={danger ? "danger" : "primary"} busy={busy}>{busy ? vi.common.saving : title}</Button>
        </>
      }>
      <form id="note-form" noValidate className="grid gap-3" onSubmit={(e) => {
        e.preventDefault();
        const bad = !note.trim() || note.length > 2000;
        setWrong(bad);
        if (bad) ref.current?.focus();
        else onSubmit(note.trim());
      }}>
        {intro && <p>{intro}</p>}
        <Field htmlFor="note-text" label={label} hint={hint} error={wrong && (danger ? vi.post.fieldErrors.reason : vi.post.fieldErrors.note)}>
          <Textarea {...fieldProps("note-text", wrong, true)} ref={ref} required value={note}
            onChange={(e) => { setNote(e.target.value); setWrong(false); }} />
        </Field>
        {children}
      </form>
    </Dialog>
  );
}

function CaptionSection({ draft, editable, approved, tooLong, textRef, pending, locked, error, onReload, onSave }: {
  draft: ReturnType<typeof useCaptionDraft>;
  editable: boolean;
  approved: boolean;
  tooLong: boolean;
  textRef: RefObject<HTMLTextAreaElement | null>;
  pending: boolean;
  locked: boolean;
  error: ActionError | null;
  onReload: () => void;
  onSave: () => void;
}) {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft.text);
      toast(vi.common.copied);
    } catch {
      // Mạng nội bộ không có https thì trình duyệt không cho dùng clipboard: chọn sẵn chữ trong ô.
      textRef.current?.select();
      toast(vi.post.copyFailed, "danger");
    }
  };
  // Còn bản nháp mà bài đã khoá sửa: vẫn hiện để người dùng sao chép, không để mất chữ.
  const showBox = editable || draft.dirty;
  return (
    <section aria-labelledby="caption-title" className="ui-card p-4 md:p-6 grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="caption-title">{vi.post.caption}</h2>
        {draft.text && <Button variant="secondary" onClick={copy}><Copy size={16} aria-hidden />{vi.common.copy}</Button>}
      </div>
      {editable && approved && <p className="text-muted">{vi.post.approvedHint}</p>}
      {showBox ? (
        <>
          <Textarea {...fieldProps("caption", tooLong)} ref={textRef} aria-labelledby="caption-title" rows={12} readOnly={!editable}
            placeholder={vi.post.captionPlaceholder} value={draft.text} onChange={(e) => draft.write(e.target.value)} />
          {tooLong && <p id="caption-error" role="alert" className="text-danger">{vi.post.fieldErrors.caption}</p>}
          {(draft.changed || (draft.dirty && !editable)) && (
            <div className="grid gap-2 rounded-ui bg-warning-soft p-3 text-warning">
              <p role="alert">{draft.changed ? vi.post.captionChanged : vi.post.unsavedCaption}</p>
              <p className="font-semibold">{vi.post.savedVersion}</p>
              <p className="max-h-60 overflow-y-auto whitespace-pre-wrap wrap-anywhere text-ink">{draft.saved || vi.post.noCaption}</p>
              <div className="flex flex-wrap gap-2">
                {editable && <Button variant="secondary" onClick={draft.keepMine}>{vi.post.keepMine}</Button>}
                <Button variant="secondary" onClick={draft.clear}>{vi.post.useSaved}</Button>
              </div>
            </div>
          )}
          <ActionAlert error={error} onReload={onReload} />
          {editable && (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" busy={pending} disabled={locked || !draft.dirty || draft.changed || tooLong} onClick={onSave}>
                {pending ? vi.common.saving : vi.common.save}
              </Button>
              <span role="status" className="text-muted">{draft.dirty && vi.post.unsavedCaption}</span>
            </div>
          )}
        </>
      ) : (
        <p className={`max-w-prose whitespace-pre-wrap wrap-anywhere ${draft.saved ? "" : "text-muted"}`}>{draft.saved || vi.post.noCaption}</p>
      )}
    </section>
  );
}

const fieldLabels: Record<string, string> = {
  title: vi.post.titleLabel, brief: vi.post.brief, caption: vi.post.caption, pillar: vi.common.pillar,
  product: vi.common.product, language: vi.common.language, channelId: vi.common.channel,
};

/** Ghi chú máy chủ lưu dạng gọn (tên trường, yyyy-MM-dd); đổi sang câu chữ cho người đọc. */
function eventNote(event: PostEventView): string | null {
  if (event.type === "assigned") return event.note ?? vi.common.unassigned;
  if (!event.note) return null;
  if (event.type === "created" && event.note.startsWith("import:")) return vi.post.imported;
  if (event.type === "edited") return event.note.split(", ").map((k) => fieldLabels[k] ?? k).join(", ");
  if (event.type === "media_changed" && /^\d+ → \d+$/.test(event.note)) return `${event.note} (${vi.post.media.toLowerCase()})`;
  return event.note.replace(/(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})/g, "$3/$2/$1 $4");
}

function History({ events }: { events: PostEventView[] }) {
  const [all, setAll] = useState(false);
  const shown = all ? events : events.slice(0, 8);
  return (
    <section aria-labelledby="history" className="ui-card p-4 md:p-6 grid min-w-0 content-start gap-2 min-[60rem]:col-start-1">
      <h2 id="history">{vi.post.history}</h2>
      {events.length === 0 && <p className="text-muted">{vi.post.noHistory}</p>}
      <ol className="divide-y divide-line">
        {shown.map((event) => {
          const text = eventNote(event);
          return (
            <li key={event.id} className="grid gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[9rem_minmax(0,1fr)]">
              <span className="text-muted">{fullDateTime(event.at)}</span>
              <span className="min-w-0">
                <span className="font-semibold">{event.actorName || vi.common.system}</span> · {vi.eventType[event.type]}
                {event.fromStatus && event.toStatus && <span> · {vi.status[event.fromStatus]} → {vi.status[event.toStatus]}</span>}
                {text && <span className="block whitespace-pre-wrap wrap-anywhere text-muted">{text}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {!all && events.length > shown.length && (
        <Button variant="ghost" className="justify-self-start" onClick={() => setAll(true)}>{vi.common.viewAll} ({events.length})</Button>
      )}
    </section>
  );
}
