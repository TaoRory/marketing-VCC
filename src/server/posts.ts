// Bài đăng: đọc, tạo, sửa, chuyển trạng thái, ghi nhận đã đăng.
// Hàm thường (không đọc cookie): nơi gọi truyền actor vào. Quyền được kiểm ở đây, không chỉ ở giao diện.
// Mọi lệnh ghi: kiểm version, UPDATE có điều kiện `version = $v` trong transaction, tăng version, thêm post_event.

import { and, asc, eq, gte, ilike, inArray, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db, schema, type Tx } from "../db";
import { dueState } from "../domain/metrics";
import {
  LANGUAGES,
  PILLARS,
  POST_STATUSES,
  PRODUCTS,
  PUBLISH_VIA,
  ROLES,
  type Actor,
  type AssetView,
  type ChannelKind,
  type ChannelView,
  type ErrorCode,
  type EventType,
  type MemberView,
  type PostEventView,
  type PostStatus,
  type PostView,
  type Result,
} from "../domain/types";
import { vi } from "../content/vi";
import { isSupportedInstant, vnDate, vnTime } from "../domain/week";
import {
  NOTE_REQUIRED,
  canEdit,
  checkCorrectPublished,
  checkPublishProof,
  checkRecordPublished,
  checkRevertPublished,
  checkTransition,
  type EditableField,
} from "../domain/workflow";

const { post, postEvent, postMedia, mediaAsset, member, channel } = schema;

/* ---------------- Lỗi nghiệp vụ và kiểm tra đầu vào (dùng chung cho reports.ts, admin.ts) ---------------- */

/** Ném trong transaction để rollback và trả mã lỗi. */
export class Fail extends Error {
  constructor(
    public code: ErrorCode,
    public fields?: Record<string, string[]>,
  ) {
    super(code);
  }
}

/** Chạy một lệnh, đổi Fail thành Result lỗi, đổi lỗi lạ thành "unexpected" (không ném ra giao diện). */
export async function guard<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (e) {
    if (e instanceof Fail) return e.fields ? { ok: false, error: e.code, fields: e.fields } : { ok: false, error: e.code };
    console.error("[server] unexpected error", e);
    return { ok: false, error: "unexpected" };
  }
}

export function parse<S extends z.ZodType>(schemaDef: S, input: unknown): z.output<S> {
  const r = schemaDef.safeParse(input);
  if (r.success) return r.data;
  const fields: Record<string, string[]> = {};
  for (const issue of r.error.issues) {
    const key = issue.path.map(String).join(".") || "_";
    (fields[key] ??= []).push(issue.message);
  }
  throw new Fail("invalid_input", fields);
}

const actorSchema = z.object({
  id: z.guid(),
  name: z.string(),
  email: z.string(),
  role: z.enum(ROLES),
});

/** actor do server truyền vào; vẫn kiểm để không bao giờ chạy lệnh ghi với actor rỗng. */
export function checkActor(actor: unknown): Actor {
  const r = actorSchema.safeParse(actor);
  if (!r.success) throw new Fail("unauthenticated");
  return r.data;
}

export function requireAdminActor(actor: unknown): Actor {
  const a = checkActor(actor);
  if (a.role !== "admin") throw new Fail("forbidden");
  return a;
}

/** id dạng UUID mà Postgres chấp nhận; chuỗi sai định dạng không được đưa vào câu truy vấn. */
export const idSchema = z.guid();
export const isId = (v: unknown): v is string => idSchema.safeParse(v).success;

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(Z|[+-](\d{2}):?(\d{2}))$/;

/** Ngày giờ trong chuỗi ISO có thật (không cho 2026-02-30 tự lăn sang tháng 3). */
function isoPartsValid(s: string): boolean {
  const m = ISO_RE.exec(s);
  if (!m) return false;
  const [y, mo, d, h, mi, sec] = [m[1], m[2], m[3], m[4], m[5], m[6] ?? "0"].map(Number);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return false;
  if (h > 23 || mi > 59 || sec > 59) return false;
  if (m[8] !== undefined && (Number(m[8]) > 14 || Number(m[9]) > 59)) return false;
  return true;
}

/**
 * Thời điểm: Date hoặc chuỗi ISO có múi giờ (không đoán theo múi giờ máy chủ), ngày có thật,
 * năm (giờ VN) trong khoảng hỗ trợ 2020-2100.
 */
export const instantSchema = z
  .union([z.date(), z.string().trim().regex(ISO_RE, "iso_datetime_with_offset")])
  .transform((v, ctx) => {
    if (typeof v === "string" && !isoPartsValid(v)) {
      ctx.addIssue({ code: "custom", message: "invalid_date" });
      return z.NEVER;
    }
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "invalid_date" });
      return z.NEVER;
    }
    if (!isSupportedInstant(d)) {
      ctx.addIssue({ code: "custom", message: "out_of_range" });
      return z.NEVER;
    }
    return d;
  });

const versionSchema = z.number().int().min(1);
const optText = (max: number) =>
  z
    .string()
    .max(max)
    .nullish()
    .transform((v) => (v == null || v.trim() === "" ? null : v));

/* ---------------- Dựng view ---------------- */

type ChannelRow = typeof channel.$inferSelect;
type MemberRow = typeof member.$inferSelect;
type PostRow = typeof post.$inferSelect;

export function toChannelView(c: ChannelRow): ChannelView {
  return {
    id: c.id,
    name: c.name,
    kind: c.kind,
    language: c.language,
    product: c.product,
    url: c.url,
    targetMin: c.targetMin,
    targetMax: c.targetMax,
    targetPeriod: c.targetPeriod,
    active: c.active,
    note: c.note,
  };
}

export function toMemberView(m: MemberRow): MemberView {
  return { id: m.id, name: m.name, email: m.email, role: m.role, title: m.title, active: m.active };
}

type Q = typeof db | Tx;

async function buildViews(q: Q, rows: PostRow[], now = new Date()): Promise<PostView[]> {
  if (rows.length === 0) return [];
  const channelIds = [...new Set(rows.map((r) => r.channelId))];
  const memberIds = [
    ...new Set(rows.flatMap((r) => [r.assigneeId, r.publishedById]).filter((x): x is string => x !== null)),
  ];
  const postIds = rows.map((r) => r.id);

  const [channels, members, media] = await Promise.all([
    q.select().from(channel).where(inArray(channel.id, channelIds)),
    memberIds.length ? q.select().from(member).where(inArray(member.id, memberIds)) : Promise.resolve([]),
    q
      .select({ postId: postMedia.postId, position: postMedia.position, asset: mediaAsset })
      .from(postMedia)
      .innerJoin(mediaAsset, eq(mediaAsset.id, postMedia.assetId))
      .where(inArray(postMedia.postId, postIds))
      .orderBy(asc(postMedia.position), asc(mediaAsset.name)),
  ]);

  const assetIds = [...new Set(media.map((m) => m.asset.id))];
  const usage = assetIds.length
    ? await q
        .select({ assetId: postMedia.assetId, n: sql<number>`count(*)::int` })
        .from(postMedia)
        .innerJoin(post, eq(post.id, postMedia.postId))
        .where(and(inArray(postMedia.assetId, assetIds), ne(post.status, "cancelled")))
        .groupBy(postMedia.assetId)
    : [];
  const usedCount = new Map(usage.map((u) => [u.assetId, Number(u.n)]));

  const chMap = new Map(channels.map((c) => [c.id, toChannelView(c)]));
  const mMap = new Map(members.map((m) => [m.id, toMemberView(m)]));
  const mediaByPost = new Map<string, AssetView[]>();
  for (const m of media) {
    const a = m.asset;
    const list = mediaByPost.get(m.postId) ?? [];
    list.push({
      id: a.id,
      name: a.name,
      kind: a.kind,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      folderPath: a.folderPath,
      webViewLink: a.webViewLink,
      driveModifiedAt: a.driveModifiedAt,
      missing: a.missingAt !== null,
      usedCount: usedCount.get(a.id) ?? 0,
    });
    mediaByPost.set(m.postId, list);
  }

  return rows.map((r) => ({
    id: r.id,
    groupId: r.groupId,
    title: r.title,
    brief: r.brief,
    caption: r.caption,
    channel: chMap.get(r.channelId)!,
    pillar: r.pillar,
    product: r.product,
    language: r.language,
    status: r.status,
    dueState: dueState(r, now),
    assignee: r.assigneeId ? mMap.get(r.assigneeId) ?? null : null,
    scheduledAt: r.scheduledAt,
    publishedAt: r.publishedAt,
    publishedUrl: r.publishedUrl,
    publishedBy: r.publishedById ? mMap.get(r.publishedById) ?? null : null,
    reviewNote: r.reviewNote,
    important: r.important,
    media: mediaByPost.get(r.id) ?? [],
    version: r.version,
  }));
}

async function viewById(q: Q, id: string): Promise<PostView> {
  const rows = await q.select().from(post).where(eq(post.id, id));
  if (!rows[0]) throw new Fail("not_found");
  return (await buildViews(q, rows))[0];
}

/* ---------------- Đọc ---------------- */

const listFilterSchema = z
  .object({
    from: z.date().optional(),
    to: z.date().optional(),
    channelId: z.string().max(100).optional(),
    /** null = bài chưa giao ai. */
    assigneeId: z.string().nullable().optional(),
    status: z.array(z.enum(POST_STATUSES)).optional(),
    q: z.string().max(200).optional(),
    assetId: z.string().optional(),
  })
  .partial();

export type ListPostsFilter = z.input<typeof listFilterSchema>;

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Bài theo bộ lọc, scheduledAt tăng dần. `to` loại trừ. Bộ lọc sai (vd. id hỏng) trả danh sách rỗng. */
export async function listPosts(f: ListPostsFilter = {}): Promise<PostView[]> {
  const r = listFilterSchema.safeParse(f ?? {});
  if (!r.success) return [];
  const v = r.data;
  const conds: SQL[] = [];
  if (v.from) conds.push(gte(post.scheduledAt, v.from));
  if (v.to) conds.push(lt(post.scheduledAt, v.to));
  if (v.channelId) conds.push(eq(post.channelId, v.channelId));
  if (v.assigneeId === null) conds.push(isNull(post.assigneeId));
  else if (v.assigneeId !== undefined) {
    if (!isId(v.assigneeId)) return [];
    conds.push(eq(post.assigneeId, v.assigneeId));
  }
  if (v.status) {
    if (v.status.length === 0) return [];
    conds.push(inArray(post.status, v.status));
  }
  if (v.assetId !== undefined) {
    if (!isId(v.assetId)) return [];
    conds.push(
      inArray(post.id, db.select({ id: postMedia.postId }).from(postMedia).where(eq(postMedia.assetId, v.assetId))),
    );
  }
  const q = v.q?.trim();
  if (q) {
    const pat = `%${escapeLike(q)}%`;
    conds.push(or(ilike(post.title, pat), ilike(post.brief, pat), ilike(post.caption, pat))!);
  }
  const rows = await db
    .select()
    .from(post)
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(asc(post.scheduledAt), asc(post.createdAt), asc(post.id));
  return buildViews(db, rows);
}

/**
 * Bài, lịch sử (mới nhất trước) và các bài cùng nhóm, đọc trong MỘT snapshot nhất quán
 * (REPEATABLE READ, chỉ đọc) để không thấy bài "planned" cạnh event "published". id sai hoặc không có: null.
 */
export async function getPost(
  id: string,
): Promise<{ post: PostView; events: PostEventView[]; siblings: PostView[] } | null> {
  if (!isId(id)) return null;
  return db.transaction(
    async (tx) => {
      const rows = await tx.select().from(post).where(eq(post.id, id));
      if (!rows[0]) return null;
      const row = rows[0];
      const [view] = await buildViews(tx, rows);
      const events = await tx
        .select({ e: postEvent, actorName: member.name })
        .from(postEvent)
        .leftJoin(member, eq(member.id, postEvent.actorId))
        .where(eq(postEvent.postId, id))
        .orderBy(sql`${postEvent.at} desc`, sql`${postEvent.id} desc`);
      const siblingRows = row.groupId
        ? await tx
            .select()
            .from(post)
            .where(and(eq(post.groupId, row.groupId), ne(post.id, id)))
            .orderBy(asc(post.scheduledAt), asc(post.channelId))
        : [];
      return {
        post: view,
        events: events.map(({ e, actorName }) => ({
          id: e.id,
          type: e.type,
          // actorId null = hệ thống (vd. nạp kế hoạch, đăng tự động); giao diện tự hiển thị nhãn khi chuỗi rỗng.
          actorName: actorName ?? "",
          fromStatus: e.fromStatus,
          toStatus: e.toStatus,
          note: e.note,
          at: e.at,
        })),
        siblings: await buildViews(tx, siblingRows),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

/* ---------------- Ghi: phần dùng chung ---------------- */

type EventInput = { type: EventType; fromStatus?: PostStatus | null; toStatus?: PostStatus | null; note?: string | null };

async function addEvents(tx: Tx, postId: string, actorId: string | null, events: EventInput[], at: Date) {
  if (events.length === 0) return;
  await tx.insert(postEvent).values(
    events.map((e) => ({
      postId,
      actorId,
      type: e.type,
      fromStatus: e.fromStatus ?? null,
      toStatus: e.toStatus ?? null,
      note: e.note ?? null,
      at,
    })),
  );
}

/** Đọc bài và so version. Không khoá dòng: UPDATE có điều kiện ở `bump` là chốt chặn thật. */
async function loadForWrite(tx: Tx, id: string, version: number): Promise<PostRow> {
  const rows = await tx.select().from(post).where(eq(post.id, id));
  const row = rows[0];
  if (!row) throw new Fail("not_found");
  if (row.version !== version) throw new Fail("conflict");
  return row;
}

/**
 * UPDATE ... WHERE id = $id AND version = $version, tăng version.
 * Hai lệnh ghi đồng thời cùng version: lệnh sau chờ khoá dòng, đọc lại điều kiện, không khớp, 0 dòng => conflict.
 */
async function bump(tx: Tx, id: string, version: number, set: Partial<typeof post.$inferInsert>, at: Date) {
  const updated = await tx
    .update(post)
    .set({ ...set, version: sql`${post.version} + 1`, updatedAt: at })
    .where(and(eq(post.id, id), eq(post.version, version)))
    .returning({ id: post.id });
  if (updated.length !== 1) throw new Fail("conflict");
}

async function activeMember(q: Q, id: string): Promise<MemberRow> {
  const rows = await q.select().from(member).where(eq(member.id, id));
  if (!rows[0] || !rows[0].active) throw new Fail("invalid_input", { assigneeId: ["not_found"] });
  return rows[0];
}

/** Kiểm tra tư liệu tồn tại; tư liệu mới gắn không được đang "missing" trên Drive. */
async function checkAssets(q: Q, ids: string[], alreadyAttached: Set<string> = new Set()) {
  if (ids.length === 0) return;
  const rows = await q
    .select({ id: mediaAsset.id, missingAt: mediaAsset.missingAt })
    .from(mediaAsset)
    .where(inArray(mediaAsset.id, ids));
  const found = new Map(rows.map((r) => [r.id, r]));
  const bad = ids.filter((id) => {
    const r = found.get(id);
    return !r || (r.missingAt !== null && !alreadyAttached.has(id));
  });
  if (bad.length) throw new Fail("invalid_input", { assetIds: bad.map((b) => `not_found:${b}`) });
}

async function setMedia(tx: Tx, postId: string, assetIds: string[]) {
  await tx.delete(postMedia).where(eq(postMedia.postId, postId));
  if (assetIds.length)
    await tx.insert(postMedia).values(assetIds.map((assetId, position) => ({ postId, assetId, position })));
}

const uniqueIds = z
  .array(idSchema)
  .max(50)
  .refine((a) => new Set(a).size === a.length, "duplicate");

/** Không gian khoá advisory cho nhóm bài (cặp khoá: [namespace, hashtext(groupId)]). */
const GROUP_LOCK_NS = 0x76636367; // "vccg"

/**
 * Mỗi kênh tối đa một bài (không tính bài huỷ) trong một nhóm. Khoá theo nhóm tới hết transaction
 * nên hai lệnh sửa đồng thời không cùng lọt qua kiểm tra.
 */
async function checkGroupChannel(tx: Tx, groupId: string | null, postId: string, channelId: string) {
  if (!groupId) return;
  await tx.execute(sql`select pg_advisory_xact_lock(${GROUP_LOCK_NS}, hashtext(${groupId}))`);
  const taken = await tx
    .select({ id: post.id })
    .from(post)
    .where(and(eq(post.groupId, groupId), ne(post.id, postId), eq(post.channelId, channelId), ne(post.status, "cancelled")))
    .limit(1);
  if (taken.length) throw new Fail("invalid_input", { channelId: ["taken_in_group"] });
}

/* ---------------- Ghi chú lịch sử (tiếng Việt, lưu cố định lúc ghi) ---------------- */

const fmtVn = (d: Date) => `${vnDate(d)} ${vnTime(d)}`;
const SEP = " · ";
const memberLabel = (name: string | null | undefined) => name ?? vi.common.unassigned;
const FIELD_LABEL = {
  title: vi.post.titleLabel,
  brief: vi.post.brief,
  caption: vi.post.caption,
} as const;

async function channelNames(q: Q, ids: string[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids)];
  if (!uniq.length) return new Map();
  const rows = await q.select({ id: channel.id, name: channel.name }).from(channel).where(inArray(channel.id, uniq));
  return new Map(rows.map((r) => [r.id, r.name]));
}

async function memberNames(q: Q, ids: (string | null)[]): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.filter((x): x is string => !!x))];
  if (!uniq.length) return new Map();
  const rows = await q.select({ id: member.id, name: member.name }).from(member).where(inArray(member.id, uniq));
  return new Map(rows.map((r) => [r.id, r.name]));
}

async function mediaNote(q: Q, before: string[], after: string[]): Promise<string> {
  const ids = [...new Set([...before, ...after])];
  const rows = ids.length
    ? await q.select({ id: mediaAsset.id, name: mediaAsset.name }).from(mediaAsset).where(inArray(mediaAsset.id, ids))
    : [];
  const name = new Map(rows.map((r) => [r.id, r.name]));
  const added = after.filter((x) => !before.includes(x)).map((x) => name.get(x) ?? x);
  const removed = before.filter((x) => !after.includes(x)).map((x) => name.get(x) ?? x);
  const parts: string[] = [];
  if (added.length) parts.push(`thêm ${added.join(", ")}`);
  if (removed.length) parts.push(`bỏ ${removed.join(", ")}`);
  if (!parts.length) parts.push("đổi thứ tự");
  return `${vi.post.media}: ${parts.join("; ")}`;
}

/* ---------------- createPosts ---------------- */

const createSchema = z.object({
  title: z.string().trim().min(1).max(300),
  brief: optText(5000),
  caption: optText(20000),
  pillar: z.enum(PILLARS),
  product: z.enum(PRODUCTS),
  assigneeId: idSchema.nullish(),
  assetIds: uniqueIds.default([]),
  important: z.boolean().default(false),
  targets: z
    .array(z.object({ channelId: z.string().min(1).max(100), scheduledAt: instantSchema }))
    .min(1)
    .max(20),
});
export type CreatePostsInput = z.input<typeof createSchema>;

/** Admin tạo bài; nhiều kênh thì mỗi kênh một bài, chung groupId (không được trùng kênh). Ngôn ngữ lấy theo kênh. */
export async function createPosts(actor: Actor, input: CreatePostsInput): Promise<Result<{ ids: string[] }>> {
  return guard(async () => {
    const a = requireAdminActor(actor);
    const v = parse(createSchema, input);
    const seen = new Set<string>();
    const dup: [string, string[]][] = [];
    v.targets.forEach((t, i) => {
      if (seen.has(t.channelId)) dup.push([`targets.${i}.channelId`, ["duplicate"]]);
      seen.add(t.channelId);
    });
    if (dup.length) throw new Fail("invalid_input", Object.fromEntries(dup));
    return db.transaction(async (tx) => {
      const chIds = [...new Set(v.targets.map((t) => t.channelId))];
      const chs = await tx.select().from(channel).where(inArray(channel.id, chIds));
      const chMap = new Map(chs.map((c) => [c.id, c]));
      const badCh = v.targets.flatMap((t, i) =>
        chMap.get(t.channelId)?.active ? [] : [[`targets.${i}.channelId`, ["not_found"]] as [string, string[]]],
      );
      if (badCh.length) throw new Fail("invalid_input", Object.fromEntries(badCh));
      const assignee = v.assigneeId ? await activeMember(tx, v.assigneeId) : null;
      await checkAssets(tx, v.assetIds);

      const now = new Date();
      const groupId = v.targets.length > 1 ? crypto.randomUUID() : null;
      const ids: string[] = [];
      for (const t of v.targets) {
        const ch = chMap.get(t.channelId)!;
        const [row] = await tx
          .insert(post)
          .values({
            groupId,
            title: v.title,
            brief: v.brief,
            caption: v.caption,
            channelId: ch.id,
            pillar: v.pillar,
            product: v.product,
            language: ch.language,
            status: "planned",
            assigneeId: assignee?.id ?? null,
            createdById: a.id,
            important: v.important,
            scheduledAt: t.scheduledAt,
            createdAt: now,
            updatedAt: now,
          })
          .returning({ id: post.id });
        await setMedia(tx, row.id, v.assetIds);
        const note = [
          `${vi.common.channel}: ${ch.name}`,
          `${vi.common.assignee}: ${memberLabel(assignee?.name)}`,
          `${vi.common.scheduledAt}: ${fmtVn(t.scheduledAt)}`,
        ].join(SEP);
        await addEvents(tx, row.id, a.id, [{ type: "created", toStatus: "planned", note }], now);
        ids.push(row.id);
      }
      return { ids };
    });
  });
}

/* ---------------- updatePost ---------------- */

const patchSchema = z
  .object({
    title: z.string().trim().min(1).max(300),
    brief: optText(5000),
    caption: optText(20000),
    pillar: z.enum(PILLARS),
    product: z.enum(PRODUCTS),
    language: z.enum(LANGUAGES),
    channelId: z.string().min(1).max(100),
    assigneeId: idSchema.nullable(),
    scheduledAt: instantSchema,
    assetIds: uniqueIds,
    important: z.boolean(),
  })
  .partial()
  .strict();
export type PostPatch = z.input<typeof patchSchema>;

/**
 * Sửa bài. Quyền theo `canEdit`; chỉ các trường thật sự đổi giá trị mới bị xét quyền
 * (giao diện gửi cả form cũng không sao). Admin sửa bài approved không làm mất duyệt.
 * Đổi kênh mà không gửi language: ngôn ngữ theo kênh mới. Bài trong nhóm không được trùng kênh với bài cùng nhóm.
 */
export async function updatePost(actor: Actor, id: string, version: number, patch: PostPatch): Promise<Result<PostView>> {
  return guard(async () => {
    const a = checkActor(actor);
    if (!isId(id)) throw new Fail("not_found");
    const ver = parse(versionSchema, version);
    const v = parse(patchSchema, patch ?? {});
    return db.transaction(async (tx) => {
      const row = await loadForWrite(tx, id, ver);
      const perm = canEdit(a, row);
      if (!perm.any) throw new Fail("forbidden");

      const currentAssets = (
        await tx
          .select({ id: postMedia.assetId })
          .from(postMedia)
          .where(eq(postMedia.postId, id))
          .orderBy(asc(postMedia.position))
      ).map((r) => r.id);

      const set: Partial<typeof post.$inferInsert> = {};
      const changed = new Set<EditableField>();
      const simple = ["title", "brief", "caption", "pillar", "product", "language", "channelId", "assigneeId", "important"] as const;
      for (const k of simple) {
        if (v[k] !== undefined && v[k] !== row[k]) {
          (set as Record<string, unknown>)[k] = v[k];
          changed.add(k);
        }
      }
      if (v.scheduledAt && v.scheduledAt.getTime() !== row.scheduledAt.getTime()) {
        set.scheduledAt = v.scheduledAt;
        changed.add("scheduledAt");
      }
      const assetsChanged = v.assetIds !== undefined && v.assetIds.join(",") !== currentAssets.join(",");
      if (assetsChanged) changed.add("assetIds");

      const notAllowed = [...changed].filter((f) => !perm.fields.includes(f));
      if (notAllowed.length) throw new Fail("forbidden", Object.fromEntries(notAllowed.map((f) => [f, ["forbidden"]])));
      if (changed.size === 0) return buildViews(tx, [row]).then((x) => x[0]);

      if (changed.has("channelId")) {
        const [ch] = await tx.select().from(channel).where(eq(channel.id, set.channelId!));
        if (!ch || !ch.active) throw new Fail("invalid_input", { channelId: ["not_found"] });
        if (v.language === undefined && ch.language !== row.language) {
          set.language = ch.language;
          changed.add("language");
        }
        await checkGroupChannel(tx, row.groupId, id, ch.id);
      }
      if (changed.has("assigneeId")) {
        if (set.assigneeId) await activeMember(tx, set.assigneeId);
        else if (row.status !== "planned" && row.status !== "cancelled") throw new Fail("missing_assignee");
      }
      if (assetsChanged) await checkAssets(tx, v.assetIds!, new Set(currentAssets));

      const now = new Date();
      await bump(tx, id, ver, set, now);
      if (assetsChanged) await setMedia(tx, id, v.assetIds!);

      const events: EventInput[] = [];
      const edited: string[] = [];
      if (changed.has("channelId")) {
        const names = await channelNames(tx, [row.channelId, set.channelId!]);
        edited.push(`${vi.common.channel}: ${names.get(row.channelId) ?? row.channelId} → ${names.get(set.channelId!) ?? set.channelId}`);
      }
      if (changed.has("language")) edited.push(`${vi.common.language}: ${vi.language[row.language]} → ${vi.language[set.language!]}`);
      if (changed.has("pillar")) edited.push(`${vi.common.pillar}: ${vi.pillar[row.pillar]} → ${vi.pillar[set.pillar!]}`);
      if (changed.has("product")) edited.push(`${vi.common.product}: ${vi.product[row.product]} → ${vi.product[set.product!]}`);
      if (changed.has("important")) edited.push(set.important ? vi.post.markedImportant : vi.post.unmarkedImportant);
      const texts = (["title", "brief", "caption"] as const).filter((f) => changed.has(f)).map((f) => FIELD_LABEL[f]);
      if (texts.length) edited.push(`Đã sửa: ${texts.join(", ")}`);
      if (edited.length) events.push({ type: "edited", note: edited.join(SEP) });
      if (changed.has("assigneeId")) {
        const names = await memberNames(tx, [row.assigneeId, set.assigneeId ?? null]);
        const from = memberLabel(row.assigneeId ? names.get(row.assigneeId) : null);
        const to = memberLabel(set.assigneeId ? names.get(set.assigneeId) : null);
        events.push({ type: "assigned", note: `${vi.common.assignee}: ${from} → ${to}` });
      }
      if (changed.has("scheduledAt"))
        events.push({ type: "rescheduled", note: `${vi.common.scheduledAt}: ${fmtVn(row.scheduledAt)} → ${fmtVn(set.scheduledAt!)}` });
      if (assetsChanged) events.push({ type: "media_changed", note: await mediaNote(tx, currentAssets, v.assetIds!) });
      await addEvents(tx, id, a.id, events, now);
      return viewById(tx, id);
    });
  });
}

/* ---------------- transitionPost ---------------- */

const noteSchema = optText(2000);
const requiredNote = z
  .string({ error: "required" })
  .trim()
  .min(1, "required")
  .max(2000);

/**
 * Chuyển trạng thái theo bảng trong SPEC. Sang "published" phải đi qua `recordPublished` (cần bằng chứng và giờ đăng)
 * nên ở đây trả missing_url. Sang changes_requested bắt buộc có ghi chú. Khôi phục bài huỷ (cancelled → planned)
 * xoá ghi chú duyệt cũ và không được trùng kênh với bài cùng nhóm đang hoạt động.
 */
export async function transitionPost(
  actor: Actor,
  id: string,
  version: number,
  to: PostStatus,
  note?: string | null,
): Promise<Result<PostView>> {
  return guard(async () => {
    const a = checkActor(actor);
    if (!isId(id)) throw new Fail("not_found");
    const ver = parse(versionSchema, version);
    const target = parse(z.enum(POST_STATUSES), to);
    const n = parse(noteSchema, note);
    return db.transaction(async (tx) => {
      const row = await loadForWrite(tx, id, ver);
      const err = checkTransition(a, row, target);
      if (err) throw new Fail(err);
      if (target === "published") throw new Fail("missing_url");
      if (NOTE_REQUIRED.includes(target) && !n) throw new Fail("invalid_input", { note: ["required"] });

      const set: Partial<typeof post.$inferInsert> = { status: target };
      if (target === "changes_requested") set.reviewNote = n;
      if (target === "approved") set.reviewNote = null;
      if (row.status === "cancelled" && target === "planned") {
        set.reviewNote = null;
        await checkGroupChannel(tx, row.groupId, id, row.channelId);
      }
      const now = new Date();
      await bump(tx, id, ver, set, now);
      await addEvents(tx, id, a.id, [{ type: "status_changed", fromStatus: row.status, toStatus: target, note: n }], now);
      return viewById(tx, id);
    });
  });
}

/* ---------------- recordPublished / correctPublished / revertPublished ---------------- */

export type PublishInput = {
  /** Link bài đã đăng. Kênh email/zalo được bỏ trống nếu có `note` mô tả bằng chứng (xem urlRequired). */
  url?: string | null;
  publishedAt: string | Date;
  /** Ghi chú bằng chứng; vào event. Bắt buộc khi kênh email/zalo không có link. */
  note?: string | null;
  externalId?: string | null;
  via?: "manual" | "auto";
};

const publishSchema = z.object({
  url: z.unknown(),
  publishedAt: instantSchema,
  note: optText(2000),
  externalId: z.string().trim().max(200).nullish(),
  via: z.enum(PUBLISH_VIA).optional(),
});

async function channelKindOf(tx: Tx, channelId: string): Promise<ChannelKind> {
  const [ch] = await tx.select({ kind: channel.kind }).from(channel).where(eq(channel.id, channelId));
  if (!ch) throw new Fail("unexpected");
  return ch.kind;
}

function checkPublishInput(input: unknown, now: Date, kind: ChannelKind) {
  if (input === null || typeof input !== "object") throw new Fail("invalid_input");
  const raw = input as { url?: unknown; note?: unknown };
  const proofErr = checkPublishProof(kind, raw.url, raw.note);
  if (proofErr) throw new Fail(proofErr, { url: [proofErr] });
  const v = parse(publishSchema, input);
  if (v.publishedAt.getTime() > now.getTime()) throw new Fail("future_publish_date", { publishedAt: ["future"] });
  const url = typeof v.url === "string" && v.url.trim() ? v.url.trim() : null;
  return { ...v, url };
}

const proofText = (url: string | null, at: Date | null, note?: string | null) =>
  `${url ?? "(không có link)"} (${at ? fmtVn(at) : ""})${note ? `${SEP}${vi.common.note}: ${note}` : ""}`;

/**
 * Đường DUY NHẤT ghi nhận bài đã đăng (tay bây giờ, tự động sau này).
 * Người được giao hoặc admin, từ approved; admin được ghi nhận từ mọi trạng thái trừ cancelled/published.
 */
export async function recordPublished(
  actor: Actor,
  id: string,
  version: number,
  input: PublishInput,
): Promise<Result<PostView>> {
  return guard(async () => {
    const a = checkActor(actor);
    if (!isId(id)) throw new Fail("not_found");
    const ver = parse(versionSchema, version);
    return db.transaction(async (tx) => {
      const row = await loadForWrite(tx, id, ver);
      const err = checkRecordPublished(a, row);
      if (err) throw new Fail(err);
      const now = new Date();
      const v = checkPublishInput(input, now, await channelKindOf(tx, row.channelId));
      await bump(
        tx,
        id,
        ver,
        {
          status: "published",
          publishedAt: v.publishedAt,
          publishedUrl: v.url,
          publishedById: a.id,
          publishedVia: v.via ?? "manual",
          externalId: v.externalId ?? null,
        },
        now,
      );
      await addEvents(
        tx,
        id,
        a.id,
        [{ type: "published", fromStatus: row.status, toStatus: "published", note: proofText(v.url, v.publishedAt, v.note) }],
        now,
      );
      return viewById(tx, id);
    });
  });
}

/** Admin sửa link, giờ đăng hoặc ghi chú bằng chứng của bài đã đăng; ghi event publish_corrected (cũ → mới). */
export async function correctPublished(
  actor: Actor,
  id: string,
  version: number,
  input: { url?: string | null; publishedAt: string | Date; note?: string | null },
): Promise<Result<PostView>> {
  return guard(async () => {
    const a = checkActor(actor);
    if (!isId(id)) throw new Fail("not_found");
    const ver = parse(versionSchema, version);
    return db.transaction(async (tx) => {
      const row = await loadForWrite(tx, id, ver);
      const err = checkCorrectPublished(a, row);
      if (err) throw new Fail(err);
      const now = new Date();
      const v = checkPublishInput(
        { url: input?.url, publishedAt: input?.publishedAt, note: input?.note },
        now,
        await channelKindOf(tx, row.channelId),
      );
      if (v.url === row.publishedUrl && v.publishedAt.getTime() === row.publishedAt?.getTime() && !v.note) {
        return (await buildViews(tx, [row]))[0];
      }
      await bump(tx, id, ver, { publishedAt: v.publishedAt, publishedUrl: v.url }, now);
      await addEvents(
        tx,
        id,
        a.id,
        [{ type: "publish_corrected", note: `${proofText(row.publishedUrl, row.publishedAt)} → ${proofText(v.url, v.publishedAt, v.note)}` }],
        now,
      );
      return viewById(tx, id);
    });
  });
}

/**
 * Admin đưa bài bị đánh dấu đã đăng NHẦM về approved: bắt buộc ghi chú, xoá giờ đăng, link, người ghi nhận,
 * cách đăng và externalId; event status_changed giữ lại link và giờ cũ trong ghi chú.
 */
export async function revertPublished(actor: Actor, id: string, version: number, note: string): Promise<Result<PostView>> {
  return guard(async () => {
    const a = checkActor(actor);
    if (!isId(id)) throw new Fail("not_found");
    const ver = parse(versionSchema, version);
    return db.transaction(async (tx) => {
      const row = await loadForWrite(tx, id, ver);
      const err = checkRevertPublished(a, row);
      if (err) throw new Fail(err);
      const n = parse(z.object({ note: requiredNote }), { note }).note;
      const now = new Date();
      await bump(
        tx,
        id,
        ver,
        { status: "approved", publishedAt: null, publishedUrl: null, publishedById: null, publishedVia: null, externalId: null },
        now,
      );
      await addEvents(
        tx,
        id,
        a.id,
        [
          {
            type: "status_changed",
            fromStatus: "published",
            toStatus: "approved",
            note: `${n}${SEP}Trước đó: ${proofText(row.publishedUrl, row.publishedAt)}`,
          },
        ],
        now,
      );
      return viewById(tx, id);
    });
  });
}
