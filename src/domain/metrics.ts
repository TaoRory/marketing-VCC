// Tính dueState và số liệu báo cáo tuần. Thuần: nhận dữ liệu đã nạp, không đọc DB.
// Định nghĩa từng con số theo đúng chú thích trong src/domain/types.ts.

import type {
  ChannelView,
  ChannelWeekRow,
  DueState,
  MemberView,
  MemberWeekRow,
  Pillar,
  PostStatus,
  ReportPostRow,
  WeekReport,
} from "./types";
import { PILLARS } from "./types";
import { addDays, endOfVnDay, monthRange, quarterRange, weekRange, weekStartOfYmd } from "./week";

/**
 * - cancelled: bài huỷ;
 * - on_time / late: đã đăng, so publishedAt với hết NGÀY hẹn theo giờ VN (00:00 hôm sau, loại trừ);
 * - upcoming: chưa tới giờ hẹn; due: đã tới giờ, còn trong ngày hẹn; overdue: qua ngày hẹn chưa đăng.
 */
export function dueState(
  p: { status: PostStatus; scheduledAt: Date; publishedAt: Date | null },
  now: Date,
): DueState {
  if (p.status === "cancelled") return "cancelled";
  const end = endOfVnDay(p.scheduledAt);
  if (p.status === "published" && p.publishedAt) {
    return p.publishedAt.getTime() < end.getTime() ? "on_time" : "late";
  }
  if (now.getTime() < p.scheduledAt.getTime()) return "upcoming";
  if (now.getTime() < end.getTime()) return "due";
  return "overdue";
}

/** Bài tối thiểu để tính số liệu. */
export type MetricPost = {
  id: string;
  channelId: string;
  assigneeId: string | null;
  pillar: Pillar;
  status: PostStatus;
  scheduledAt: Date;
  publishedAt: Date | null;
};

/**
 * Kỳ tính mục tiêu của kênh cho tuần bắt đầu weekStart.
 * Tuần nằm vắt qua hai tháng (hoặc hai quý) thì lấy tháng (quý) chứa ngày THỨ HAI của tuần.
 */
export function targetWindow(period: ChannelView["targetPeriod"], weekStart: string): { from: Date; to: Date } | null {
  switch (period) {
    case "week":
      return weekRange(weekStart);
    case "month":
      return monthRange(weekStart);
    case "quarter":
      return quarterRange(weekStart);
    default:
      return null;
  }
}

/**
 * Khoảng publishedAt mà server cần nạp để tính đủ actualInWeek và target.actual:
 * hợp của tuần, tháng và quý chứa thứ Hai.
 */
export function publishedWindow(weekStart: string): { from: Date; to: Date } {
  const ws = weekStartOfYmd(weekStart);
  const w = weekRange(ws);
  const q = quarterRange(ws); // quý chứa tháng chứa tuần
  return {
    from: new Date(Math.min(w.from.getTime(), q.from.getTime())),
    to: new Date(Math.max(w.to.getTime(), q.to.getTime())),
  };
}

const inRange = (d: Date | null, r: { from: Date; to: Date }) =>
  d !== null && d.getTime() >= r.from.getTime() && d.getTime() < r.to.getTime();

type Counts = Omit<ChannelWeekRow, "channel" | "target">;

const zero = (): Counts => ({
  planned: 0,
  published: 0,
  onTime: 0,
  late: 0,
  due: 0,
  overdue: 0,
  upcoming: 0,
  actualInWeek: 0,
});

/**
 * Báo cáo tuần.
 * @param channels mọi kênh (cả kênh tắt), đúng thứ tự hiển thị. Kênh tắt chỉ xuất hiện khi tuần đó có bài
 *   (hẹn trong tuần hoặc đăng thật trong tuần).
 * @param members thành viên có thể được giao (để hiện tên). Thành viên chỉ xuất hiện khi có bài hẹn trong tuần.
 * @param posts mọi bài có scheduledAt trong tuần HOẶC publishedAt trong `publishedWindow(weekStart)`;
 *   bài ngoài các khoảng này bị bỏ qua nên truyền thừa cũng không sai.
 */
export function buildWeekReport(input: {
  weekStart: string;
  now: Date;
  channels: ChannelView[];
  members: MemberView[];
  posts: MetricPost[];
}): WeekReport {
  const weekStart = weekStartOfYmd(input.weekStart);
  const week = weekRange(weekStart);
  const { now } = input;

  const plannedPosts = input.posts.filter((p) => p.status !== "cancelled" && inRange(p.scheduledAt, week));
  const publishedPosts = input.posts.filter((p) => p.status === "published" && p.publishedAt !== null);

  const add = (c: Counts, p: MetricPost) => {
    c.planned++;
    const s = dueState(p, now);
    if (s === "on_time" || s === "late") c.published++;
    if (s === "on_time") c.onTime++;
    else if (s === "late") c.late++;
    else if (s === "due") c.due++;
    else if (s === "overdue") c.overdue++;
    else if (s === "upcoming") c.upcoming++;
  };

  const channels: ChannelWeekRow[] = [];
  for (const ch of input.channels) {
    const c = zero();
    for (const p of plannedPosts) if (p.channelId === ch.id) add(c, p);
    c.actualInWeek = publishedPosts.filter((p) => p.channelId === ch.id && inRange(p.publishedAt, week)).length;
    if (!ch.active && c.planned === 0 && c.actualInWeek === 0) continue;
    const win = targetWindow(ch.targetPeriod, weekStart);
    const target = win
      ? {
          min: ch.targetMin,
          max: ch.targetMax,
          period: ch.targetPeriod,
          actual: publishedPosts.filter((p) => p.channelId === ch.id && inRange(p.publishedAt, win)).length,
        }
      : null;
    channels.push({ channel: ch, ...c, target });
  }

  // Tổng: cộng mọi bài trong tuần (kể cả bài thuộc kênh không có trong danh sách, nếu có).
  const totals = zero();
  for (const p of plannedPosts) add(totals, p);
  totals.actualInWeek = publishedPosts.filter((p) => inRange(p.publishedAt, week)).length;

  const denom = totals.planned - totals.upcoming - totals.due;
  const onTimeRate = denom > 0 ? totals.onTime / denom : null;

  const memberById = new Map(input.members.map((m) => [m.id, m]));
  const byMember = new Map<string | null, MemberWeekRow>();
  for (const p of plannedPosts) {
    const key = p.assigneeId;
    let row = byMember.get(key);
    if (!row) {
      row = { member: key ? memberById.get(key) ?? null : null, planned: 0, published: 0, onTime: 0, late: 0, overdue: 0 };
      byMember.set(key, row);
    }
    const s = dueState(p, now);
    row.planned++;
    if (s === "on_time" || s === "late") row.published++;
    if (s === "on_time") row.onTime++;
    if (s === "late") row.late++;
    if (s === "overdue") row.overdue++;
  }
  const members = [...byMember.entries()]
    .sort(([ka, a], [kb, b]) => {
      if (ka === null) return 1;
      if (kb === null) return -1;
      return (a.member?.name ?? "").localeCompare(b.member?.name ?? "", "vi");
    })
    .map(([, r]) => r);

  const pillars = PILLARS.map((pillar) => {
    const ps = plannedPosts.filter((p) => p.pillar === pillar);
    return { pillar, planned: ps.length, published: ps.filter((p) => p.status === "published").length };
  });

  return {
    weekStart,
    weekEnd: addDays(weekStart, 6),
    generatedAt: now.toISOString(),
    totals,
    onTimeRate,
    channels,
    members,
    pillars,
  };
}

/** Bài kèm đủ thông tin để dựng dòng báo cáo. */
export type RowPost = MetricPost & {
  title: string;
  publishedUrl: string | null;
  publishedById: string | null;
};

/**
 * Danh sách bài của báo cáo tuần, cùng định nghĩa với buildWeekReport:
 * - bài hẹn trong tuần, không tính bài huỷ (khớp `planned`);
 * - cộng bài đăng thật trong tuần nhưng hẹn tuần khác (carriedOver; cùng với bài hẹn trong tuần đã đăng trong tuần khớp `actualInWeek`).
 * Sắp theo giờ hẹn. Tên kênh/người lấy từ channels/members truyền vào.
 */
export function buildReportPostRows(input: {
  weekStart: string;
  now: Date;
  channels: { id: string; name: string }[];
  members: { id: string; name: string }[];
  posts: RowPost[];
}): ReportPostRow[] {
  const week = weekRange(weekStartOfYmd(input.weekStart));
  const chName = new Map(input.channels.map((c) => [c.id, c.name]));
  const mName = new Map(input.members.map((m) => [m.id, m.name]));
  const rows: { p: RowPost; carriedOver: boolean }[] = [];
  for (const p of input.posts) {
    if (inRange(p.scheduledAt, week)) {
      if (p.status !== "cancelled") rows.push({ p, carriedOver: false });
    } else if (p.status === "published" && inRange(p.publishedAt, week)) {
      rows.push({ p, carriedOver: true });
    }
  }
  rows.sort(
    (a, b) =>
      a.p.scheduledAt.getTime() - b.p.scheduledAt.getTime() ||
      a.p.channelId.localeCompare(b.p.channelId) ||
      a.p.id.localeCompare(b.p.id),
  );
  return rows.map(({ p, carriedOver }) => ({
    id: p.id,
    title: p.title,
    channelId: p.channelId,
    channelName: chName.get(p.channelId) ?? p.channelId,
    assigneeName: p.assigneeId ? mName.get(p.assigneeId) ?? null : null,
    status: p.status,
    dueState: dueState(p, input.now),
    scheduledAt: p.scheduledAt.toISOString(),
    publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
    publishedUrl: p.publishedUrl,
    publishedByName: p.publishedById ? mName.get(p.publishedById) ?? null : null,
    carriedOver,
  }));
}
