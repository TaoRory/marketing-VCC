// Báo cáo tuần: tính trực tiếp, chốt (đóng băng số liệu và danh sách bài), mở lại, xuất CSV.

import { and, asc, desc, eq, gt, gte, lt, or } from "drizzle-orm";
import { z } from "zod";
import { vi } from "../content/vi";
import { db, schema, type Tx } from "../db";
import { buildReportPostRows, buildWeekReport, publishedWindow } from "../domain/metrics";
import type { Actor, MemberView, ReportPostRow, Result, WeekReport, WeekSnapshot } from "../domain/types";
import { isWeekStart, normalizeWeek, vnDate, vnTime, weekRange } from "../domain/week";
import { Fail, guard, parse, requireAdminActor, toChannelView, toMemberView } from "./posts";

const { post, channel, member, weeklyReport } = schema;

export type ClosedReport = {
  weekStart: string;
  report: WeekReport;
  /** Danh sách bài đóng băng lúc chốt. Báo cáo chốt theo dạng cũ (trước khi lưu danh sách bài) cho []. */
  posts: ReportPostRow[];
  highlights: string | null;
  issues: string | null;
  nextWeek: string | null;
  closedBy: MemberView | null;
  closedAt: Date;
};

type Q = typeof db | Tx;

/**
 * Nạp mọi thứ của một tuần rồi dựng cả số liệu lẫn danh sách bài từ CÙNG một lần đọc,
 * nên hai phần luôn khớp nhau (xem buildReportPostRows).
 * Các truy vấn chạy tuần tự để dùng được trong một transaction (một kết nối).
 */
async function loadWeek(q: Q, ws: string, now: Date): Promise<WeekSnapshot> {
  const week = weekRange(ws);
  const pub = publishedWindow(ws);
  const channels = await q.select().from(channel).orderBy(asc(channel.sortOrder), asc(channel.name));
  const members = await q.select().from(member);
  const posts = await q
    .select({
      id: post.id,
      title: post.title,
      channelId: post.channelId,
      assigneeId: post.assigneeId,
      pillar: post.pillar,
      status: post.status,
      scheduledAt: post.scheduledAt,
      publishedAt: post.publishedAt,
      publishedUrl: post.publishedUrl,
      publishedById: post.publishedById,
    })
    .from(post)
    .where(
      or(
        and(gte(post.scheduledAt, week.from), lt(post.scheduledAt, week.to)),
        and(eq(post.status, "published"), gte(post.publishedAt, pub.from), lt(post.publishedAt, pub.to)),
      ),
    );
  const channelViews = channels.map(toChannelView);
  const memberViews = members.map(toMemberView);
  return {
    report: buildWeekReport({ weekStart: ws, now, channels: channelViews, members: memberViews, posts }),
    posts: buildReportPostRows({ weekStart: ws, now, channels: channelViews, members: memberViews, posts }),
  };
}

/** Đọc số liệu và danh sách bài trong một snapshot nhất quán (REPEATABLE READ, chỉ đọc). */
function loadWeekConsistent(ws: string, now: Date): Promise<WeekSnapshot> {
  return db.transaction((tx) => loadWeek(tx, ws, now), { isolationLevel: "repeatable read", accessMode: "read only" });
}

/**
 * Số liệu sống của tuần. weekStart là ngày bất kỳ (đưa về thứ Hai của tuần đó);
 * chuỗi sai định dạng thì dùng tuần hiện tại, không ném lỗi.
 */
export async function getWeekReport(weekStart: string, now: Date = new Date()): Promise<WeekReport> {
  return (await loadWeek(db, normalizeWeek(weekStart, now), now)).report;
}

/** Danh sách bài sống của tuần (cùng quy ước với getWeekReport), dùng cho tuần chưa chốt. */
export async function getWeekPostRows(weekStart: string, now: Date = new Date()): Promise<ReportPostRow[]> {
  return (await loadWeek(db, normalizeWeek(weekStart, now), now)).posts;
}

/** Số liệu và danh sách bài sống của tuần, đọc nhất quán (khi cần cả hai, vd. xuất CSV tuần chưa chốt). */
export async function getWeekSnapshot(weekStart: string, now: Date = new Date()): Promise<WeekSnapshot> {
  return loadWeekConsistent(normalizeWeek(weekStart, now), now);
}

/** Chuẩn hoá cột snapshot: dạng mới { report, posts } hoặc dạng cũ chỉ có WeekReport (posts = []). */
function readSnapshot(raw: unknown): WeekSnapshot {
  const o = (raw ?? {}) as Partial<WeekSnapshot>;
  if (o && typeof o === "object" && o.report && typeof o.report === "object") {
    return { report: o.report, posts: Array.isArray(o.posts) ? o.posts : [] };
  }
  return { report: raw as WeekReport, posts: [] };
}

async function readClosed(where: ReturnType<typeof eq> | undefined, limit?: number): Promise<ClosedReport[]> {
  const q = db
    .select({ r: weeklyReport, m: member })
    .from(weeklyReport)
    .leftJoin(member, eq(member.id, weeklyReport.closedById))
    .where(where)
    .orderBy(desc(weeklyReport.weekStart));
  const rows = limit ? await q.limit(limit) : await q;
  return rows.map(({ r, m }) => {
    const snap = readSnapshot(r.snapshot);
    return {
      weekStart: r.weekStart,
      report: snap.report,
      posts: snap.posts,
      highlights: r.highlights,
      issues: r.issues,
      nextWeek: r.nextWeek,
      closedBy: m ? toMemberView(m) : null,
      closedAt: r.closedAt,
    };
  });
}

/** Báo cáo đã chốt của tuần (weekStart phải là thứ Hai), hoặc null. */
export async function getClosedReport(weekStart: string): Promise<ClosedReport | null> {
  if (!isWeekStart(weekStart)) return null;
  return (await readClosed(eq(weeklyReport.weekStart, weekStart)))[0] ?? null;
}

/** Các báo cáo đã chốt, mới nhất trước. */
export async function listClosedReports(limit = 52): Promise<ClosedReport[]> {
  const n = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 520) : 52;
  return readClosed(undefined, n);
}

const weekSchema = z.string().refine(isWeekStart, "week_start_monday");
const notesSchema = z
  .object({
    highlights: z.string().max(10000).nullish(),
    issues: z.string().max(10000).nullish(),
    nextWeek: z.string().max(10000).nullish(),
  })
  .strict();
const blankToNull = (s: string | null | undefined) => (s == null || s.trim() === "" ? null : s);

/**
 * Admin chốt tuần: đóng băng số liệu VÀ danh sách bài, đọc trong cùng một snapshot DB. Tuần chưa kết thúc vẫn chốt được.
 * Đã chốt rồi thì conflict cho tới khi mở lại (INSERT ... ON CONFLICT DO NOTHING nên hai lệnh chốt đồng thời chỉ một thắng).
 */
export async function closeWeek(
  actor: Actor,
  weekStart: string,
  notes: { highlights?: string | null; issues?: string | null; nextWeek?: string | null } = {},
): Promise<Result<ClosedReport>> {
  return guard(async () => {
    const a = requireAdminActor(actor);
    const ws = parse(weekSchema, weekStart);
    const n = parse(notesSchema, notes ?? {});
    const now = new Date();
    const snapshot = await loadWeekConsistent(ws, now);
    const inserted = await db
      .insert(weeklyReport)
      .values({
        weekStart: ws,
        snapshot,
        highlights: blankToNull(n.highlights),
        issues: blankToNull(n.issues),
        nextWeek: blankToNull(n.nextWeek),
        closedById: a.id,
        closedAt: now,
      })
      .onConflictDoNothing({ target: weeklyReport.weekStart })
      .returning({ weekStart: weeklyReport.weekStart });
    if (inserted.length === 0) throw new Fail("conflict");
    const closed = await getClosedReport(ws);
    if (!closed) throw new Fail("unexpected");
    return closed;
  });
}

/**
 * Cập nhật báo cáo đã chốt: tính lại số liệu và ghi đè trong một lệnh, nên không có lúc nào tuần bị mất báo cáo.
 * closedAt là lần chốt người dùng đang thấy; khác đi thì conflict. So sánh lệch dưới 1 ms vì Postgres lưu tới micro giây.
 */
export async function recloseWeek(
  actor: Actor,
  weekStart: string,
  closedAt: string,
  notes: { highlights?: string | null; issues?: string | null; nextWeek?: string | null },
): Promise<Result<ClosedReport>> {
  return guard(async () => {
    const a = requireAdminActor(actor);
    const ws = parse(weekSchema, weekStart);
    const n = parse(notesSchema, notes);
    const seen = parse(
      z
        .string()
        .trim()
        .min(1)
        .transform((v) => new Date(v))
        .refine((d) => !Number.isNaN(d.getTime()), "invalid_date"),
      closedAt,
    );
    const now = new Date();
    const snapshot = await loadWeekConsistent(ws, now);
    const updated = await db
      .update(weeklyReport)
      .set({
        snapshot,
        highlights: blankToNull(n.highlights),
        issues: blankToNull(n.issues),
        nextWeek: blankToNull(n.nextWeek),
        closedById: a.id,
        closedAt: now,
      })
      .where(
        and(
          eq(weeklyReport.weekStart, ws),
          gt(weeklyReport.closedAt, new Date(seen.getTime() - 1)),
          lt(weeklyReport.closedAt, new Date(seen.getTime() + 1)),
        ),
      )
      .returning({ weekStart: weeklyReport.weekStart });
    const closed = await getClosedReport(ws);
    if (!closed) throw new Fail("not_found");
    if (updated.length === 0) throw new Fail("conflict");
    return closed;
  });
}

/* ---------------- CSV ---------------- */

/**
 * Ô CSV: chặn chèn công thức (ô chữ bắt đầu bằng = + - @, tab hoặc CR được thêm dấu ' phía trước),
 * rồi đặt trong ngoặc kép khi có dấu phẩy, ngoặc kép, xuống dòng (ngoặc kép bên trong được nhân đôi).
 */
export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  let s = typeof v === "number" ? (Number.isFinite(v) ? String(v) : "") : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const csvRow = (cells: (string | number | null | undefined)[]) => cells.map(csvCell).join(",");

const pct = (x: number | null) => (x === null ? "" : `${Math.round(x * 100)}%`);

/**
 * CSV cho Excel: UTF-8 có BOM, dòng CRLF. Phần đầu là số liệu báo cáo, sau đó danh sách bài.
 * rows: danh sách bài của tuần, sống (getWeekSnapshot / getWeekPostRows) hoặc đóng băng (getClosedReport().posts),
 * giữ nguyên thứ tự truyền vào.
 */
export function weekReportCsv(r: WeekReport, rows: ReportPostRow[]): string {
  const d = vi.dashboard;
  const c = vi.common;
  const lines: string[] = [];
  lines.push(csvRow([vi.reports.title, `${r.weekStart} – ${r.weekEnd}`]));
  lines.push(csvRow([vi.reports.generatedAt, r.generatedAt]));
  lines.push(csvRow([d.onTimeRate, pct(r.onTimeRate)]));
  lines.push("");

  const countHeader = [d.planned, d.published, d.onTime, d.late, d.due, d.overdue, d.upcoming, d.actualInWeek];
  lines.push(csvRow([c.channel, ...countHeader, d.target, vi.channels.targetPeriod]));
  for (const row of r.channels) {
    const t = row.target;
    lines.push(
      csvRow([
        row.channel.name,
        row.planned,
        row.published,
        row.onTime,
        row.late,
        row.due,
        row.overdue,
        row.upcoming,
        row.actualInWeek,
        t ? `${t.actual}/${t.min === t.max ? t.min : `${t.min}-${t.max}`}` : "",
        t ? vi.targetPeriod[t.period] : "",
      ]),
    );
  }
  const tt = r.totals;
  lines.push(
    csvRow([c.total, tt.planned, tt.published, tt.onTime, tt.late, tt.due, tt.overdue, tt.upcoming, tt.actualInWeek]),
  );
  lines.push("");

  lines.push(csvRow([c.assignee, d.planned, d.published, d.onTime, d.late, d.overdue]));
  for (const m of r.members) {
    lines.push(csvRow([m.member?.name ?? c.unassigned, m.planned, m.published, m.onTime, m.late, m.overdue]));
  }
  lines.push("");

  lines.push(csvRow([c.pillar, d.planned, d.published]));
  for (const p of r.pillars) lines.push(csvRow([vi.pillar[p.pillar], p.planned, p.published]));
  lines.push("");

  lines.push(
    csvRow([
      c.date,
      c.time,
      c.channel,
      vi.post.titleLabel,
      c.status,
      c.dueState,
      c.assignee,
      c.publishedAt,
      c.publishedUrl,
      vi.post.publishedBy,
      c.note,
    ]),
  );
  for (const p of rows) {
    const sched = new Date(p.scheduledAt);
    const pub = p.publishedAt ? new Date(p.publishedAt) : null;
    lines.push(
      csvRow([
        vnDate(sched),
        vnTime(sched),
        p.channelName,
        p.title,
        vi.status[p.status],
        vi.due[p.dueState],
        p.assigneeName ?? c.unassigned,
        pub ? `${vnDate(pub)} ${vnTime(pub)}` : "",
        p.publishedUrl ?? "",
        p.publishedByName ?? "",
        p.carriedOver ? vi.reports.carriedOver : "",
      ]),
    );
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n";
}
