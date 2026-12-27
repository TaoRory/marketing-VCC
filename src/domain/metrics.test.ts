import { describe, expect, it } from "vitest";
import { buildReportPostRows, buildWeekReport, dueState, publishedWindow, targetWindow, type MetricPost, type RowPost } from "./metrics";
import type { ChannelView, MemberView, ReportPostRow, WeekReport } from "./types";
import { fromVn, weekRange } from "./week";

const at = (d: string, t: string) => fromVn(d, t);

describe("dueState", () => {
  const sched = at("2027-01-04", "09:00");
  const p = (over: Partial<Parameters<typeof dueState>[0]> = {}) => ({
    status: "in_progress" as const,
    scheduledAt: sched,
    publishedAt: null,
    ...over,
  });
  it("chưa đăng: upcoming / due / overdue theo ngày VN", () => {
    expect(dueState(p(), at("2027-01-04", "08:59"))).toBe("upcoming");
    expect(dueState(p(), at("2027-01-04", "09:00"))).toBe("due");
    expect(dueState(p(), at("2027-01-04", "23:59"))).toBe("due");
    expect(dueState(p(), at("2027-01-05", "00:00"))).toBe("overdue");
  });
  it("đã đăng: không muộn hơn hết ngày hẹn là đúng hạn", () => {
    const now = at("2027-02-01", "00:00");
    expect(dueState(p({ status: "published", publishedAt: at("2027-01-03", "10:00") }), now)).toBe("on_time");
    expect(dueState(p({ status: "published", publishedAt: new Date(at("2027-01-05", "00:00").getTime() - 1000) }), now)).toBe("on_time");
    expect(dueState(p({ status: "published", publishedAt: at("2027-01-05", "00:00") }), now)).toBe("late");
  });
  it("huỷ", () => {
    expect(dueState(p({ status: "cancelled" }), at("2027-01-10", "00:00"))).toBe("cancelled");
  });
});

const ch = (id: string, over: Partial<ChannelView> = {}): ChannelView => ({
  id,
  name: id,
  kind: "facebook",
  language: "vi",
  product: "singapore",
  url: null,
  targetMin: 0,
  targetMax: 0,
  targetPeriod: "none",
  active: true,
  note: null,
  ...over,
});
const mem = (id: string, name: string): MemberView => ({ id, name, email: `${id}@x.vn`, role: "editor", active: true });

let seq = 0;
const post = (over: Partial<MetricPost>): MetricPost => ({
  id: `p${++seq}`,
  channelId: "fb",
  assigneeId: null,
  pillar: "guide",
  status: "planned",
  scheduledAt: at("2027-03-29", "09:00"),
  publishedAt: null,
  ...over,
});

describe("kỳ mục tiêu", () => {
  it("tuần vắt hai tháng, hai quý: lấy tháng/quý của thứ Hai", () => {
    // Tuần 29/03 - 04/04/2027
    expect(targetWindow("month", "2027-03-29")).toEqual({ from: at("2027-03-01", "00:00"), to: at("2027-04-01", "00:00") });
    expect(targetWindow("quarter", "2027-03-29")).toEqual({ from: at("2027-01-01", "00:00"), to: at("2027-04-01", "00:00") });
    expect(targetWindow("week", "2027-03-29")).toEqual({ from: at("2027-03-29", "00:00"), to: at("2027-04-05", "00:00") });
    expect(targetWindow("none", "2027-03-29")).toBeNull();
    // khoảng nạp dữ liệu phủ cả quý lẫn phần tuần tràn sang tháng 4
    expect(publishedWindow("2027-03-29")).toEqual({ from: at("2027-01-01", "00:00"), to: at("2027-04-05", "00:00") });
  });
});

describe("buildWeekReport", () => {
  const channels = [
    ch("fb", { targetMin: 3, targetMax: 4, targetPeriod: "week" }),
    ch("web", { kind: "website", targetMin: 3, targetMax: 4, targetPeriod: "month" }),
    ch("press", { kind: "press", targetMin: 2, targetMax: 2, targetPeriod: "quarter" }),
    ch("zalo", { kind: "zalo" }),
    ch("old", { active: false }),
    ch("old2", { active: false }),
  ];
  const lan = mem("lan", "Lan");
  const an = mem("an", "An");
  const now = at("2027-04-01", "12:00"); // thứ Năm của tuần 29/03

  const posts: MetricPost[] = [
    // fb, trong tuần
    post({ channelId: "fb", assigneeId: "lan", status: "published", scheduledAt: at("2027-03-29", "09:00"), publishedAt: at("2027-03-29", "20:00") }), // on_time
    post({ channelId: "fb", assigneeId: "lan", status: "published", scheduledAt: at("2027-03-30", "09:00"), publishedAt: at("2027-03-31", "08:00"), pillar: "proof" }), // late, đăng trong tuần
    post({ channelId: "fb", assigneeId: "an", status: "approved", scheduledAt: at("2027-03-31", "09:00") }), // overdue
    post({ channelId: "fb", assigneeId: null, status: "planned", scheduledAt: at("2027-04-01", "10:00") }), // due
    post({ channelId: "fb", assigneeId: "an", status: "in_progress", scheduledAt: at("2027-04-03", "10:00"), pillar: "ecosystem" }), // upcoming
    post({ channelId: "fb", assigneeId: "an", status: "cancelled", scheduledAt: at("2027-03-30", "10:00") }), // không tính
    // fb: hẹn tuần trước, đăng trong tuần này => actualInWeek, không vào planned
    post({ channelId: "fb", status: "published", scheduledAt: at("2027-03-26", "09:00"), publishedAt: at("2027-03-29", "08:00") }),
    // fb: hẹn tuần này nhưng đăng tuần sau (đặt now xa hơn ở test khác) - ở đây chưa có
    // web: tháng 3 đã đăng 2 bài (một bài từ đầu tháng), một bài đăng 02/04 (tháng 4, không tính mục tiêu tháng 3)
    post({ channelId: "web", status: "published", scheduledAt: at("2027-03-02", "09:00"), publishedAt: at("2027-03-02", "09:00") }),
    post({ channelId: "web", status: "published", scheduledAt: at("2027-03-31", "09:00"), publishedAt: at("2027-03-31", "09:00") }),
    post({ channelId: "web", status: "published", scheduledAt: at("2027-04-01", "09:00"), publishedAt: at("2027-04-01", "09:00") }),
    // press: quý 1
    post({ channelId: "press", status: "published", scheduledAt: at("2027-01-15", "09:00"), publishedAt: at("2027-01-15", "09:00") }),
    // kênh tắt có bài trong tuần => hiện; old2 không có bài => ẩn
    post({ channelId: "old", status: "planned", assigneeId: "lan", scheduledAt: at("2027-04-04", "23:59") }),
    // ngoài tuần, không liên quan
    post({ channelId: "fb", status: "planned", scheduledAt: at("2027-04-05", "00:00") }),
  ];
  const r = buildWeekReport({ weekStart: "2027-03-29", now, channels, members: [lan, an], posts });

  it("thông tin tuần", () => {
    expect(r.weekStart).toBe("2027-03-29");
    expect(r.weekEnd).toBe("2027-04-04");
    expect(r.generatedAt).toBe(now.toISOString());
  });

  it("dòng kênh và kênh tắt", () => {
    expect(r.channels.map((c) => c.channel.id)).toEqual(["fb", "web", "press", "zalo", "old"]);
    const fb = r.channels[0];
    expect(fb).toMatchObject({ planned: 5, published: 2, onTime: 1, late: 1, due: 1, overdue: 1, upcoming: 1, actualInWeek: 3 });
    expect(fb.target).toEqual({ min: 3, max: 4, period: "week", actual: 3 });
    const zalo = r.channels.find((c) => c.channel.id === "zalo")!;
    expect(zalo.target).toBeNull();
    expect(zalo.planned).toBe(0);
  });

  it("mục tiêu tháng/quý tính theo ngày đăng thật trong kỳ của thứ Hai", () => {
    const web = r.channels.find((c) => c.channel.id === "web")!;
    expect(web.actualInWeek).toBe(2); // 31/03 và 01/04
    expect(web.target).toEqual({ min: 3, max: 4, period: "month", actual: 2 }); // 02/03 và 31/03; 01/04 thuộc tháng 4
    const press = r.channels.find((c) => c.channel.id === "press")!;
    expect(press.target).toEqual({ min: 2, max: 2, period: "quarter", actual: 1 });
  });

  it("tổng và tỷ lệ đúng hạn", () => {
    // planned: fb 5 + web 2 (29/03, 01/04) + old 1 = 8
    expect(r.totals).toEqual({ planned: 8, published: 4, onTime: 3, late: 1, due: 1, overdue: 1, upcoming: 2, actualInWeek: 5 });
    // onTime / (planned - upcoming - due) = 3 / 5
    expect(r.onTimeRate).toBeCloseTo(3 / 5);
  });

  it("theo người và trụ cột", () => {
    expect(r.members.map((m) => m.member?.name ?? null)).toEqual(["An", "Lan", null]);
    const an = r.members[0];
    expect(an).toMatchObject({ planned: 2, published: 0, overdue: 1 });
    const lanRow = r.members[1];
    expect(lanRow).toMatchObject({ planned: 3, published: 2, onTime: 1, late: 1, overdue: 0 });
    expect(r.members[2]).toMatchObject({ planned: 3, published: 2 }); // fb due + 2 web
    expect(r.pillars).toEqual([
      { pillar: "guide", planned: 6, published: 3 },
      { pillar: "proof", planned: 1, published: 1 },
      { pillar: "ecosystem", planned: 1, published: 0 },
    ]);
  });

  const rowPosts: RowPost[] = posts.map((p) => ({
    ...p,
    title: `Bài ${p.id}`,
    publishedUrl: p.publishedAt ? `https://x.vn/${p.id}` : null,
    publishedById: p.publishedAt ? "lan" : null,
  }));
  const rows = buildReportPostRows({ weekStart: "2027-03-29", now, channels, members: [lan, an], posts: rowPosts });

  it("danh sách bài: hẹn trong tuần (trừ huỷ) + đăng trong tuần nhưng hẹn tuần khác, theo giờ hẹn", () => {
    expect(rows.length).toBe(8 + 1);
    const carried = rows.filter((x) => x.carriedOver);
    expect(carried.map((x) => x.scheduledAt)).toEqual([at("2027-03-26", "09:00").toISOString()]);
    expect(rows[0].carriedOver).toBe(true); // hẹn 26/03 nên đứng đầu
    const times = rows.map((x) => x.scheduledAt);
    expect([...times].sort()).toEqual(times);
    expect(rows.some((x) => x.status === "cancelled")).toBe(false);
    const first = rows.find((x) => x.channelId === "fb" && x.status === "published" && !x.carriedOver)!;
    expect(first).toMatchObject({ channelName: "fb", assigneeName: "Lan", publishedByName: "Lan", dueState: "on_time" });
    expect(rows.find((x) => x.channelId === "old")).toMatchObject({ assigneeName: "Lan", publishedAt: null, publishedUrl: null, dueState: "upcoming" });
    expect(JSON.parse(JSON.stringify(rows))).toEqual(rows); // JSON thuần
  });

  it("danh sách bài khớp từng con số của báo cáo", () => {
    expectRowsMatchReport(r, rows);
  });

  it("bài hẹn trong tuần nhưng đăng ngoài tuần: vẫn tính planned/published, không tính actualInWeek", () => {
    const early = post({ id: "early", channelId: "zalo", status: "published", scheduledAt: at("2027-03-29", "09:00"), publishedAt: at("2027-03-28", "20:00") }); // đăng CN trước
    const lateNext = post({ id: "lateNext", channelId: "zalo", status: "published", scheduledAt: at("2027-04-04", "20:00"), publishedAt: at("2027-04-05", "08:00") }); // đăng T2 sau
    const x = buildWeekReport({ weekStart: "2027-03-29", now: at("2027-04-10", "00:00"), channels, members: [], posts: [early, lateNext] });
    const zalo = x.channels.find((c) => c.channel.id === "zalo")!;
    expect(zalo).toMatchObject({ planned: 2, published: 2, onTime: 1, late: 1, actualInWeek: 0 });
    expect(x.totals).toMatchObject({ planned: 2, published: 2, onTime: 1, late: 1, actualInWeek: 0 });
    const xr = buildReportPostRows({
      weekStart: "2027-03-29",
      now: at("2027-04-10", "00:00"),
      channels,
      members: [],
      posts: [early, lateNext].map((p) => ({ ...p, title: p.id, publishedUrl: null, publishedById: null })),
    });
    expect(xr.map((r) => [r.id, r.carriedOver, r.dueState])).toEqual([
      ["early", false, "on_time"],
      ["lateNext", false, "late"],
    ]);
    expectRowsMatchReport(x, xr);
  });

  it("tuần trống: tỷ lệ null, kênh đang bật vẫn hiện", () => {
    const e = buildWeekReport({ weekStart: "2027-05-05", now, channels, members: [], posts: [] });
    expect(e.weekStart).toBe("2027-05-03");
    expect(e.onTimeRate).toBeNull();
    expect(e.channels.map((c) => c.channel.id)).toEqual(["fb", "web", "press", "zalo"]);
    expect(e.members).toEqual([]);
  });

  it("chỉ có bài chưa tới hạn: mẫu số 0 => null", () => {
    const e = buildWeekReport({
      weekStart: "2027-03-29",
      now: at("2027-03-29", "00:00"),
      channels,
      members: [],
      posts: [post({ scheduledAt: at("2027-03-30", "09:00") })],
    });
    expect(e.totals.upcoming).toBe(1);
    expect(e.onTimeRate).toBeNull();
  });
});

/** Mọi con số của báo cáo dựng lại được từ danh sách bài (dùng cả ở test DB). */
function expectRowsMatchReport(r: WeekReport, rows: ReportPostRow[]) {
  const week = weekRange(r.weekStart);
  const inWeek = (iso: string | null) => iso !== null && new Date(iso) >= week.from && new Date(iso) < week.to;
  const count = (xs: ReportPostRow[]) => {
    const planned = xs.filter((x) => !x.carriedOver);
    const by = (s: string) => planned.filter((x) => x.dueState === s).length;
    return {
      planned: planned.length,
      published: planned.filter((x) => x.status === "published").length,
      onTime: by("on_time"),
      late: by("late"),
      due: by("due"),
      overdue: by("overdue"),
      upcoming: by("upcoming"),
      actualInWeek: xs.filter((x) => x.status === "published" && inWeek(x.publishedAt)).length,
    };
  };
  expect(count(rows)).toEqual(r.totals);
  for (const c of r.channels) {
    const { channel, target, ...counts } = c;
    void target;
    expect(count(rows.filter((x) => x.channelId === channel.id))).toEqual(counts);
  }
  // mọi kênh có bài trong danh sách đều có dòng trong báo cáo
  expect(new Set(rows.map((x) => x.channelId))).toEqual(
    new Set(r.channels.filter((c) => c.planned + c.actualInWeek > 0).map((c) => c.channel.id)),
  );
  for (const m of r.members) {
    const mine = rows.filter((x) => !x.carriedOver && x.assigneeName === (m.member?.name ?? null));
    expect(mine.length).toBe(m.planned);
  }
}
