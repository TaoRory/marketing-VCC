// Quản lý kênh và thành viên (chỉ admin ghi; ai đăng nhập cũng đọc được).

import { and, asc, eq, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "../db";
import {
  CHANNEL_KINDS,
  LANGUAGES,
  PRODUCTS,
  ROLES,
  TARGET_PERIODS,
  type Actor,
  type ChannelView,
  type MemberView,
  type Result,
} from "../domain/types";
import { Fail, guard, isId, parse, requireAdminActor, toChannelView, toMemberView } from "./posts";

const { channel, member } = schema;

/* ---------------- Kênh ---------------- */

export async function listChannels(opts: { activeOnly?: boolean } = {}): Promise<ChannelView[]> {
  const rows = await db
    .select()
    .from(channel)
    .where(opts?.activeOnly ? eq(channel.active, true) : undefined)
    .orderBy(asc(channel.sortOrder), asc(channel.name));
  return rows.map(toChannelView);
}

const httpUrl = z
  .string()
  .trim()
  .max(500)
  .refine((s) => {
    try {
      const u = new URL(s);
      return (u.protocol === "http:" || u.protocol === "https:") && !!u.hostname;
    } catch {
      return false;
    }
  }, "invalid_url");

const channelPatchSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    kind: z.enum(CHANNEL_KINDS),
    language: z.enum(LANGUAGES),
    product: z.enum(PRODUCTS),
    url: z.union([httpUrl, z.literal("").transform(() => null), z.null()]),
    targetMin: z.number().int().min(0).max(1000),
    targetMax: z.number().int().min(0).max(1000),
    targetPeriod: z.enum(TARGET_PERIODS),
    note: z.string().max(2000).nullable().transform((s) => (s == null || s.trim() === "" ? null : s)),
    active: z.boolean(),
    sortOrder: z.number().int().min(-10000).max(10000),
  })
  .partial()
  .strict();
export type ChannelPatch = z.input<typeof channelPatchSchema>;

const blankNull = (v: unknown) => (v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? null : v);

/**
 * Khoá lạc quan cho form cài đặt: `expected` chứa giá trị người dùng ĐÃ THẤY cho (ít nhất) các trường trong patch.
 * Thiếu trường trong expected hoặc có trường lạ: invalid_input. Giá trị hiện tại (đọc dưới khoá) khác expected: conflict.
 */
function checkExpected(
  patch: Record<string, unknown>,
  expected: unknown,
  current: Record<string, unknown>,
  allowed: readonly string[],
) {
  if (expected === null || typeof expected !== "object" || Array.isArray(expected)) {
    throw new Fail("invalid_input", { expected: ["required"] });
  }
  const exp = expected as Record<string, unknown>;
  const fields: Record<string, string[]> = {};
  for (const k of Object.keys(exp)) if (!allowed.includes(k)) fields[`expected.${k}`] = ["unknown"];
  for (const k of Object.keys(patch)) if (!(k in exp)) fields[`expected.${k}`] = ["required"];
  if (Object.keys(fields).length) throw new Fail("invalid_input", fields);
  for (const k of Object.keys(exp)) {
    const a = blankNull(exp[k]);
    const b = blankNull(current[k]);
    if (a !== b) throw new Fail("conflict");
  }
}

const CHANNEL_FIELDS = [
  "name",
  "kind",
  "language",
  "product",
  "url",
  "targetMin",
  "targetMax",
  "targetPeriod",
  "note",
  "active",
  "sortOrder",
] as const;

/**
 * Sửa kênh. patch: chỉ các trường đổi; expected: giá trị người dùng đã thấy cho các trường đó (lệch: conflict).
 * Mục tiêu: targetMin ≤ targetMax; kỳ "none" thì mục tiêu về 0.
 */
export async function updateChannel(
  actor: Actor,
  id: string,
  patch: ChannelPatch,
  expected: Partial<ChannelView> & Record<string, unknown>,
): Promise<Result<ChannelView>> {
  return guard(async () => {
    requireAdminActor(actor);
    if (typeof id !== "string" || id.length === 0 || id.length > 100) throw new Fail("not_found");
    const v = parse(channelPatchSchema, patch ?? {});
    return db.transaction(async (tx) => {
      const [row] = await tx.select().from(channel).where(eq(channel.id, id)).for("update");
      if (!row) throw new Fail("not_found");
      checkExpected(v, expected, row, CHANNEL_FIELDS);
      const next = { ...row, ...v };
      if (next.targetPeriod === "none") {
        next.targetMin = 0;
        next.targetMax = 0;
      }
      if (next.targetMin > next.targetMax) throw new Fail("invalid_input", { targetMax: ["lt_min"] });
      const { id: _id, ...set } = next;
      void _id;
      const [updated] = await tx.update(channel).set(set).where(eq(channel.id, id)).returning();
      return toChannelView(updated);
    });
  });
}

/* ---------------- Thành viên ---------------- */

export async function listMembers(opts: { activeOnly?: boolean } = {}): Promise<MemberView[]> {
  const rows = await db
    .select()
    .from(member)
    .where(opts?.activeOnly ? eq(member.active, true) : undefined)
    .orderBy(asc(member.name), asc(member.email));
  return rows.map(toMemberView);
}

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254));

/** Chức danh; để trống nghĩa là không có. */
const titleSchema = z.string().trim().max(60).nullable().transform((s) => s || null);

const addMemberSchema = z
  .object({
    email: emailSchema,
    name: z.string().trim().min(1).max(100),
    role: z.enum(ROLES),
    title: titleSchema.optional(),
  })
  .strict();

/** Thêm thành viên; email lưu chữ thường. Trùng email: invalid_input { email: ["taken"] }. */
export async function addMember(
  actor: Actor,
  input: { email: string; name: string; role: (typeof ROLES)[number]; title?: string | null },
): Promise<Result<MemberView>> {
  return guard(async () => {
    requireAdminActor(actor);
    const v = parse(addMemberSchema, input);
    const rows = await db
      .insert(member)
      .values({ email: v.email, name: v.name, role: v.role, title: v.title ?? null, active: true })
      .onConflictDoNothing({ target: member.email })
      .returning();
    if (rows.length === 0) throw new Fail("invalid_input", { email: ["taken"] });
    return toMemberView(rows[0]);
  });
}

const memberPatchSchema = z
  .object({
    email: emailSchema.optional(),
    name: z.string().trim().min(1).max(100),
    role: z.enum(ROLES),
    title: titleSchema,
    active: z.boolean(),
  })
  .partial()
  .strict();

/** Khoá chung để hai lệnh hạ/khoá admin đồng thời không cùng lọt qua kiểm tra "admin cuối cùng". */
const ADMIN_LOCK_KEY = 0x7663636d; // "vccm"

const MEMBER_FIELDS = ["email", "name", "role", "title", "active"] as const;

/**
 * Sửa thành viên. patch: chỉ các trường đổi; expected: giá trị người dùng đã thấy cho các trường đó,
 * so dưới khoá (lệch: conflict), để form cũ không trả lại quyền admin vừa bị hạ.
 * Không được hạ quyền hoặc khoá admin đang hoạt động cuối cùng: last_admin.
 */
export async function updateMember(
  actor: Actor,
  id: string,
  patch: { email?: string; name?: string; role?: (typeof ROLES)[number]; title?: string | null; active?: boolean },
  expected: { email?: string; name?: string; role?: (typeof ROLES)[number]; title?: string | null; active?: boolean },
): Promise<Result<MemberView>> {
  return guard(async () => {
    requireAdminActor(actor);
    if (!isId(id)) throw new Fail("not_found");
    const v = parse(memberPatchSchema, patch ?? {});
    return db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(${ADMIN_LOCK_KEY})`);
      const [row] = await tx.select().from(member).where(eq(member.id, id));
      if (!row) throw new Fail("not_found");
      checkExpected(v, expected, row, MEMBER_FIELDS);
      const next = { ...row, ...v };
      const losesAdmin = row.role === "admin" && row.active && (next.role !== "admin" || !next.active);
      if (losesAdmin) {
        const [{ n }] = await tx
          .select({ n: sql<number>`count(*)::int` })
          .from(member)
          .where(and(eq(member.role, "admin"), eq(member.active, true), ne(member.id, id)));
        if (Number(n) === 0) throw new Fail("last_admin");
      }
      const emailChanged = next.email !== row.email;
      if (emailChanged) {
        const [taken] = await tx.select({ id: member.id }).from(member).where(and(eq(member.email, next.email), ne(member.id, id)));
        if (taken) throw new Fail("invalid_input", { email: ["taken"] });
      }
      const [updated] = await tx
        .update(member)
        .set({ email: next.email, name: next.name, role: next.role, title: next.title, active: next.active })
        .where(eq(member.id, id))
        .returning();
      // Khoá, mở lại hoặc đổi email: xoá tài khoản đăng nhập kèm mọi phiên, để phiên cũ không sống lại
      // và địa chỉ email cấp cho người khác bắt đầu từ đầu.
      if (!row.active || !next.active || emailChanged) await tx.delete(schema.user).where(eq(sql`lower(${schema.user.email})`, row.email.toLowerCase()));
      return toMemberView(updated);
    });
  });
}
