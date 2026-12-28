// Kiểm thử với Postgres thật, trên DB RIÊNG vcc_mkt_test (không bao giờ dùng DB dev).
// Một file duy nhất cho posts/reports/admin để các bài không chạy song song trên cùng DB.
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor, ReportPostRow, WeekReport } from "../domain/types";
import { fromVn, weekStartOf, addDays, weekRange } from "../domain/week";

const HOST = "postgres://vcc:vcc@localhost:5436";
const TEST_DB = "vcc_mkt_test";
const TEST_URL = `${HOST}/${TEST_DB}`;

type Posts = typeof import("./posts");
type Reports = typeof import("./reports");
type Admin = typeof import("./admin");
let P: Posts;
let R: Reports;
let A: Admin;
let sql: ReturnType<typeof postgres>;

beforeAll(async () => {
  const root = postgres(`${HOST}/postgres`, { max: 1, onnotice: () => {} });
  const exists = await root`select 1 from pg_database where datname = ${TEST_DB}`;
  if (exists.length === 0) await root.unsafe(`create database ${TEST_DB}`);
  await root.end();

  sql = postgres(TEST_URL, { max: 12, onnotice: () => {} });
  const [{ db: current }] = await sql`select current_database() as db`;
  if (current !== TEST_DB) throw new Error(`Sai DB kiểm thử: ${current}`);
  // src/db/index.ts dùng lại kết nối trong globalThis.__sql: trỏ nó vào DB kiểm thử TRƯỚC khi import.
  (globalThis as { __sql?: unknown }).__sql = sql;
  process.env.DATABASE_URL = TEST_URL;

  const { drizzle } = await import("drizzle-orm/postgres-js");
  const { migrate } = await import("drizzle-orm/postgres-js/migrator");
  await migrate(drizzle(sql), { migrationsFolder: "drizzle" });

  P = await import("./posts");
  R = await import("./reports");
  A = await import("./admin");
}, 60_000);

afterAll(async () => {
  await sql?.end();
});

/* ---------------- Dữ liệu mẫu ---------------- */

const ids = {
  admin: "a1111111-1111-4111-8111-111111111111",
  admin2: "a2222222-2222-4222-8222-222222222222",
  lan: "e1111111-1111-4111-8111-111111111111",
  minh: "e2222222-2222-4222-8222-222222222222",
  ghost: "e3333333-3333-4333-8333-333333333333", // đã khoá
  asset1: "f1111111-1111-4111-8111-111111111111",
  asset2: "f2222222-2222-4222-8222-222222222222",
  assetMissing: "f3333333-3333-4333-8333-333333333333",
};
const admin: Actor = { id: ids.admin, name: "Sếp", email: "sep@vcc.vn", role: "admin" };
const admin2: Actor = { id: ids.admin2, name: "Phó", email: "pho@vcc.vn", role: "admin" };
const lan: Actor = { id: ids.lan, name: "Lan", email: "lan@vcc.vn", role: "editor" };
const minh: Actor = { id: ids.minh, name: "Minh", email: "minh@vcc.vn", role: "editor" };
const DAY = 86_400_000;

beforeEach(async () => {
  await sql`truncate post_event, post_media, post, weekly_report, media_asset, member, channel restart identity cascade`;
  await sql`insert into member (id, email, name, role, active) values
    (${ids.admin}, 'sep@vcc.vn', 'Sếp', 'admin', true),
    (${ids.admin2}, 'pho@vcc.vn', 'Phó', 'admin', true),
    (${ids.lan}, 'lan@vcc.vn', 'Lan', 'editor', true),
    (${ids.minh}, 'minh@vcc.vn', 'Minh', 'editor', true),
    (${ids.ghost}, 'ghost@vcc.vn', 'Ghost', 'editor', false)`;
  await sql`insert into channel (id, name, kind, language, product, target_min, target_max, target_period, active, sort_order) values
    ('facebook-page', 'Facebook fanpage', 'facebook', 'vi', 'singapore', 3, 4, 'week', true, 10),
    ('website-sg', 'vietcham.org.sg', 'website', 'en', 'vietnam', 3, 4, 'month', true, 20),
    ('old', 'Kênh cũ', 'zalo', 'vi', 'singapore', 0, 0, 'none', false, 30)`;
  await sql`insert into media_asset (id, drive_file_id, name, mime_type, kind, missing_at) values
    (${ids.asset1}, 'd1', 'anh1.jpg', 'image/jpeg', 'image', null),
    (${ids.asset2}, 'd2', 'anh2.jpg', 'image/jpeg', 'image', null),
    (${ids.assetMissing}, 'd3', 'mat.jpg', 'image/jpeg', 'image', now())`;
});

async function makePost(over: { assigneeId?: string | null; scheduledAt?: Date; channels?: string[] } = {}) {
  const r = await P.createPosts(admin, {
    title: "Chi phí mở công ty Singapore 2027",
    pillar: "guide",
    product: "singapore",
    assigneeId: over.assigneeId === undefined ? ids.lan : over.assigneeId,
    assetIds: [ids.asset1],
    targets: (over.channels ?? ["facebook-page"]).map((channelId) => ({
      channelId,
      scheduledAt: (over.scheduledAt ?? new Date(Date.now() + DAY)).toISOString(),
    })),
  });
  if (!r.ok) throw new Error(`createPosts: ${JSON.stringify(r)}`);
  return r.data.ids;
}

async function current(id: string) {
  const g = await P.getPost(id);
  if (!g) throw new Error("missing post");
  return g.post;
}

/** Đưa bài tới trạng thái mong muốn bằng các lệnh hợp lệ. */
async function advance(id: string, path: ("in_progress" | "in_review" | "approved" | "changes_requested" | "cancelled")[]) {
  for (const to of path) {
    const p = await current(id);
    const r = await P.transitionPost(admin, id, p.version, to, to === "changes_requested" ? "Sửa đoạn mở bài" : undefined);
    if (!r.ok) throw new Error(`advance ${to}: ${r.error}`);
  }
  return current(id);
}

/** Gửi patch kèm expected = giá trị hiện tại của các trường đó (như form vừa mở). */
async function upMember(actor: Actor, id: string, patch: { name?: string; role?: "admin" | "editor"; active?: boolean }) {
  const rows = await sql`select name, role, active from member where id = ${id}`.catch(() => []);
  const cur = (rows[0] ?? {}) as Record<string, unknown>;
  const expected = Object.fromEntries(Object.keys(patch).map((k) => [k, cur[k]]));
  return A.updateMember(actor, id, patch, expected);
}
async function upChannel(actor: Actor, id: string, patch: Record<string, unknown>) {
  const list = await A.listChannels();
  const cur = (list.find((c) => c.id === id) ?? {}) as Record<string, unknown>;
  const expected = Object.fromEntries(Object.keys(patch).filter((k) => k in cur || k === "sortOrder").map((k) => [k, cur[k]]));
  if ("sortOrder" in patch) expected.sortOrder = (await sql`select sort_order from channel where id = ${id}`)[0]?.sort_order;
  return A.updateChannel(actor, id, patch as never, expected);
}
const closedAtOf = async (week: string) => (await R.getClosedReport(week))?.closedAt.toISOString() ?? new Date().toISOString();

const eventCount = async (id: string) => (await sql`select count(*)::int as n from post_event where post_id = ${id}`)[0].n as number;

/* ---------------- Tạo, đọc, đầu vào sai ---------------- */

describe("createPosts / getPost / listPosts", () => {
  it("admin tạo nhiều kênh: mỗi kênh một bài, chung groupId, ngôn ngữ theo kênh", async () => {
    const [a, b] = await makePost({ channels: ["facebook-page", "website-sg"] });
    const g = await P.getPost(a);
    expect(g!.post.groupId).not.toBeNull();
    expect(g!.post.language).toBe("vi");
    expect(g!.post.status).toBe("planned");
    expect(g!.post.version).toBe(1);
    expect(g!.post.media.map((m) => [m.id, m.usedCount])).toEqual([[ids.asset1, 2]]);
    expect(g!.siblings.map((s) => s.id)).toEqual([b]);
    expect(g!.siblings[0].language).toBe("en");
    expect(g!.events.map((e) => e.type)).toEqual(["created"]);
    expect(g!.events[0].actorName).toBe("Sếp");
  });

  it("editor không được tạo bài; đầu vào sai trả invalid_input, không ném lỗi", async () => {
    const base = {
      title: "x",
      pillar: "guide" as const,
      product: "both" as const,
      assetIds: [],
      targets: [{ channelId: "facebook-page", scheduledAt: new Date().toISOString() }],
    };
    expect(await P.createPosts(lan, base)).toEqual({ ok: false, error: "forbidden" });
    expect((await P.createPosts(admin, { ...base, targets: [{ channelId: "khong-co", scheduledAt: new Date().toISOString() }] })).ok).toBe(false);
    const cases = [
      { ...base, targets: [{ channelId: "khong-co", scheduledAt: new Date().toISOString() }] },
      { ...base, targets: [{ channelId: "old", scheduledAt: new Date().toISOString() }] }, // kênh tắt
      { ...base, assigneeId: "not-a-uuid" },
      { ...base, assigneeId: ids.ghost }, // thành viên đã khoá
      { ...base, assigneeId: "00000000-0000-4000-8000-000000000000" },
      { ...base, assetIds: ["11111111-1111-4111-8111-111111111111"] },
      { ...base, assetIds: [ids.assetMissing] },
      { ...base, assetIds: ["'; drop table post; --"] },
      { ...base, targets: [{ channelId: "facebook-page", scheduledAt: "2027-01-04 09:00" }] }, // thiếu múi giờ
      { ...base, targets: [] },
      { ...base, title: "   " },
      { ...base, pillar: "abc" },
    ];
    for (const c of cases) {
      const r = await P.createPosts(admin, c as never);
      expect(r).toMatchObject({ ok: false, error: "invalid_input" });
    }
    expect(await P.createPosts(null as never, base)).toEqual({ ok: false, error: "unauthenticated" });
    expect((await sql`select count(*)::int as n from post`)[0].n).toBe(0);
  });

  it("id hỏng hoặc không có: null / [] / not_found, không ném lỗi", async () => {
    expect(await P.getPost("abc")).toBeNull();
    expect(await P.getPost("00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(await P.listPosts({ assigneeId: "x" })).toEqual([]);
    expect(await P.listPosts({ assetId: "x" })).toEqual([]);
    expect(await P.updatePost(admin, "abc", 1, { title: "x" })).toEqual({ ok: false, error: "not_found" });
    expect(await P.transitionPost(admin, "00000000-0000-4000-8000-000000000000", 1, "cancelled")).toEqual({ ok: false, error: "not_found" });
    expect(await P.recordPublished(admin, "abc", 1, { url: "https://x.vn", publishedAt: new Date().toISOString() })).toEqual({ ok: false, error: "not_found" });
    const [id] = await makePost();
    expect(await P.transitionPost(admin, id, 1, "nope" as never)).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await P.updatePost(admin, id, "1" as never, { title: "x" })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await P.updatePost(admin, id, 1, { status: "published" } as never)).toMatchObject({ ok: false, error: "invalid_input" });
  });

  it("listPosts lọc theo khoảng, người, trạng thái, từ khoá (thoát ký tự LIKE), tư liệu; sắp theo giờ hẹn", async () => {
    const t0 = new Date(Date.now() + 3 * DAY);
    const [late] = await makePost({ scheduledAt: new Date(t0.getTime() + DAY) });
    const [early] = await makePost({ scheduledAt: t0, assigneeId: null });
    expect((await P.listPosts({})).map((p) => p.id)).toEqual([early, late]);
    expect((await P.listPosts({ assigneeId: ids.lan })).map((p) => p.id)).toEqual([late]);
    expect((await P.listPosts({ assigneeId: null })).map((p) => p.id)).toEqual([early]);
    expect((await P.listPosts({ from: new Date(t0.getTime() + 1), to: new Date(t0.getTime() + 2 * DAY) })).map((p) => p.id)).toEqual([late]);
    expect(await P.listPosts({ status: ["published"] })).toEqual([]);
    expect((await P.listPosts({ q: "singapore" })).length).toBe(2);
    expect(await P.listPosts({ q: "100%" })).toEqual([]);
    expect((await P.listPosts({ assetId: ids.asset1 })).length).toBe(2);
    expect(await P.listPosts({ assetId: ids.asset2 })).toEqual([]);
  });
});

/* ---------------- Quyền sửa ---------------- */

describe("updatePost: quyền", () => {
  it("editor được giao chỉ sửa caption và tư liệu; editor khác bị chặn", async () => {
    const [id] = await makePost();
    expect(await P.updatePost(minh, id, 1, { caption: "x" })).toEqual({ ok: false, error: "forbidden" });
    const r = await P.updatePost(lan, id, 1, { caption: "Nội dung mới", assetIds: [ids.asset2, ids.asset1] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.version).toBe(2);
    expect(r.data.caption).toBe("Nội dung mới");
    expect(r.data.media.map((m) => m.id)).toEqual([ids.asset2, ids.asset1]);
    const title = await P.updatePost(lan, id, 2, { title: "Tiêu đề khác" });
    expect(title).toMatchObject({ ok: false, error: "forbidden", fields: { title: ["forbidden"] } });
    // gửi lại nguyên giá trị cũ của trường cấm thì không tính là sửa
    expect((await P.updatePost(lan, id, 2, { title: r.data.title, caption: "Lần 2" })).ok).toBe(true);
    const types = (await P.getPost(id))!.events.map((e) => e.type).sort();
    expect(types).toEqual(["created", "edited", "edited", "media_changed"]);
  });

  it("bài quan trọng: quản lý bật tắt được và có ghi lịch sử, editor thì không", async () => {
    const [id] = await makePost();
    expect((await current(id)).important).toBe(false);
    expect(await P.updatePost(lan, id, 1, { important: true })).toMatchObject({ ok: false, error: "forbidden", fields: { important: ["forbidden"] } });
    expect(await P.updatePost(admin, id, 1, { important: true })).toMatchObject({ ok: true, data: { important: true, version: 2 } });
    expect(await P.updatePost(admin, id, 2, { important: false })).toMatchObject({ ok: true, data: { important: false, version: 3 } });
    const notes = (await P.getPost(id))!.events.filter((e) => e.type === "edited").map((e) => e.note).sort();
    expect(notes).toEqual(["Bỏ đánh dấu bài quan trọng", "Đánh dấu bài quan trọng"]);
  });

  it("editor không sửa khi in_review, approved; admin sửa approved không mất duyệt", async () => {
    const [id] = await makePost();
    let p = await advance(id, ["in_progress", "in_review"]);
    expect(await P.updatePost(lan, id, p.version, { caption: "x" })).toEqual({ ok: false, error: "forbidden" });
    p = await advance(id, ["approved"]);
    expect(await P.updatePost(lan, id, p.version, { caption: "x" })).toEqual({ ok: false, error: "forbidden" });
    const r = await P.updatePost(admin, id, p.version, { caption: "Admin sửa", assetIds: [] });
    expect(r).toMatchObject({ ok: true, data: { status: "approved", caption: "Admin sửa", media: [] } });
  });

  it("admin không sửa bài đã đăng hoặc đã huỷ", async () => {
    const [id] = await makePost();
    const p = await advance(id, ["cancelled"]);
    expect(await P.updatePost(admin, id, p.version, { title: "x" })).toEqual({ ok: false, error: "forbidden" });
  });

  it("admin đổi kênh (ngôn ngữ theo kênh mới), giao người, đổi lịch: mỗi loại một event", async () => {
    const [id] = await makePost({ assigneeId: null });
    const when = new Date(Date.now() + 5 * DAY);
    const r = await P.updatePost(admin, id, 1, { channelId: "website-sg", assigneeId: ids.minh, scheduledAt: when.toISOString() });
    expect(r).toMatchObject({ ok: true, data: { language: "en", assignee: { id: ids.minh }, version: 2 } });
    const types = (await P.getPost(id))!.events.map((e) => e.type).sort();
    expect(types).toEqual(["assigned", "created", "edited", "rescheduled"]);
    expect(await P.updatePost(admin, id, 2, { assigneeId: ids.ghost })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await P.updatePost(admin, id, 2, { channelId: "old" })).toMatchObject({ ok: false, error: "invalid_input" });
    // đang làm thì không được bỏ người được giao
    const p = await advance(id, ["in_progress"]);
    expect(await P.updatePost(admin, id, p.version, { assigneeId: null })).toEqual({ ok: false, error: "missing_assignee" });
  });

  it("version cũ: conflict", async () => {
    const [id] = await makePost();
    expect((await P.updatePost(admin, id, 1, { title: "A" })).ok).toBe(true);
    expect(await P.updatePost(admin, id, 1, { title: "B" })).toEqual({ ok: false, error: "conflict" });
    expect(await P.transitionPost(admin, id, 1, "cancelled")).toEqual({ ok: false, error: "conflict" });
  });
});

/* ---------------- Chuyển trạng thái ---------------- */

describe("transitionPost", () => {
  it("luồng đầy đủ: version tăng và mỗi bước một event", async () => {
    const [id] = await makePost();
    let p = await current(id);
    const step = async (actor: Actor, to: Parameters<Posts["transitionPost"]>[3], note?: string) => {
      const r = await P.transitionPost(actor, id, p.version, to, note);
      expect(r).toMatchObject({ ok: true, data: { status: to, version: p.version + 1 } });
      p = await current(id);
    };
    await step(lan, "in_progress");
    await step(lan, "in_review");
    expect(await P.transitionPost(lan, id, p.version, "approved")).toEqual({ ok: false, error: "forbidden" });
    expect(await P.transitionPost(admin, id, p.version, "changes_requested")).toMatchObject({ ok: false, error: "invalid_input", fields: { note: ["required"] } });
    expect(await P.transitionPost(admin, id, p.version, "changes_requested", "   ")).toMatchObject({ ok: false, error: "invalid_input" });
    await step(admin, "changes_requested", "Thiếu số liệu");
    expect(p.reviewNote).toBe("Thiếu số liệu");
    await step(lan, "in_progress");
    await step(lan, "in_review");
    await step(admin, "approved");
    expect(p.reviewNote).toBeNull();
    expect(await P.transitionPost(lan, id, p.version, "published")).toEqual({ ok: false, error: "missing_url" });
    expect(await P.transitionPost(lan, id, p.version, "cancelled")).toEqual({ ok: false, error: "forbidden" });
    await step(admin, "cancelled");
    expect(await P.transitionPost(admin, id, p.version, "in_progress")).toEqual({ ok: false, error: "invalid_transition" });
    await step(admin, "planned");
    expect(await eventCount(id)).toBe(p.version); // created + 8 bước = version 9
    const ev = (await P.getPost(id))!.events;
    expect(ev.find((e) => e.toStatus === "changes_requested")?.note).toBe("Thiếu số liệu");
  });

  it("rời planned cần người được giao (trừ huỷ và trừ admin ghi nhận đã đăng)", async () => {
    const [id] = await makePost({ assigneeId: null });
    expect(await P.transitionPost(admin, id, 1, "in_progress")).toEqual({ ok: false, error: "missing_assignee" });
    expect((await P.transitionPost(admin, id, 1, "cancelled")).ok).toBe(true);
  });

  it("admin ghi nhận đã đăng bài chưa giao: được, published_by là admin, báo cáo xếp vào dòng chưa giao", async () => {
    const week = weekStartOf(new Date());
    const [id] = await makePost({ assigneeId: null, scheduledAt: fromVn(week, "00:01") });
    const r = await P.recordPublished(admin, id, 1, { url: "https://x.vn/1", publishedAt: new Date(Date.now() - 1000).toISOString() });
    expect(r).toMatchObject({ ok: true, data: { status: "published", assignee: null, publishedBy: { id: ids.admin } } });
    const rep = await R.getWeekReport(week);
    expect(rep.members).toEqual([expect.objectContaining({ member: null, planned: 1, published: 1 })]);
    const rows = await R.getWeekPostRows(week);
    expect(rows).toEqual([expect.objectContaining({ id, assigneeName: null, publishedByName: "Sếp", carriedOver: false })]);
  });

  it("editor không được giao không chuyển được gì", async () => {
    const [id] = await makePost();
    expect(await P.transitionPost(minh, id, 1, "in_progress")).toEqual({ ok: false, error: "forbidden" });
  });
});

/* ---------------- Ghi nhận đã đăng ---------------- */

describe("recordPublished / correctPublished", () => {
  const past = () => new Date(Date.now() - 60_000).toISOString();

  it("người được giao từ approved: kiểm URL và giờ đăng", async () => {
    const [id] = await makePost();
    let p = await current(id);
    expect(await P.recordPublished(lan, id, p.version, { url: "https://fb.com/1", publishedAt: past() })).toEqual({ ok: false, error: "forbidden" });
    p = await advance(id, ["in_progress", "in_review", "approved"]);
    const v = p.version;
    expect(await P.recordPublished(minh, id, v, { url: "https://fb.com/1", publishedAt: past() })).toEqual({ ok: false, error: "forbidden" });
    expect(await P.recordPublished(lan, id, v, { url: "", publishedAt: past() })).toMatchObject({ ok: false, error: "missing_url" });
    expect(await P.recordPublished(lan, id, v, { url: "ftp://fb.com/1", publishedAt: past() })).toMatchObject({ ok: false, error: "invalid_url" });
    expect(await P.recordPublished(lan, id, v, { url: "javascript:alert(1)", publishedAt: past() })).toMatchObject({ ok: false, error: "invalid_url" });
    expect(await P.recordPublished(lan, id, v, { url: "https://fb.com/1", publishedAt: new Date(Date.now() + 5 * 60_000).toISOString() })).toMatchObject({ ok: false, error: "future_publish_date" });
    expect(await P.recordPublished(lan, id, v, { url: "https://fb.com/1", publishedAt: "hôm qua" })).toMatchObject({ ok: false, error: "invalid_input" });
    expect((await current(id)).version).toBe(v); // lỗi không ghi gì

    const at = past();
    const r = await P.recordPublished(lan, id, v, { url: " https://fb.com/vietcham/1 ", publishedAt: at });
    expect(r).toMatchObject({ ok: true, data: { status: "published", publishedUrl: "https://fb.com/vietcham/1", publishedBy: { id: ids.lan }, version: v + 1 } });
    const row = (await sql`select published_via, published_at from post where id = ${id}`)[0];
    expect(row.published_via).toBe("manual");
    expect(new Date(row.published_at).toISOString()).toBe(at);
    expect((await P.getPost(id))!.events[0]).toMatchObject({ type: "published", fromStatus: "approved", toStatus: "published" });

    // published là trạng thái cuối
    expect(await P.recordPublished(admin, id, v + 1, { url: "https://fb.com/2", publishedAt: past() })).toEqual({ ok: false, error: "invalid_transition" });
    expect(await P.transitionPost(admin, id, v + 1, "cancelled")).toEqual({ ok: false, error: "invalid_transition" });
    expect(await P.updatePost(admin, id, v + 1, { caption: "x" })).toEqual({ ok: false, error: "forbidden" });

    // sửa thông tin đăng: chỉ admin
    expect(await P.correctPublished(lan, id, v + 1, { url: "https://fb.com/2", publishedAt: past() })).toEqual({ ok: false, error: "forbidden" });
    const c = await P.correctPublished(admin, id, v + 1, { url: "https://fb.com/2", publishedAt: past() });
    expect(c).toMatchObject({ ok: true, data: { publishedUrl: "https://fb.com/2", status: "published", version: v + 2 } });
    expect((await P.getPost(id))!.events[0].type).toBe("publish_corrected");
    expect(await P.correctPublished(admin, id, v + 2, { url: "https://fb.com/3", publishedAt: new Date(Date.now() + DAY).toISOString() })).toMatchObject({ ok: false, error: "future_publish_date" });
  });

  it("admin ghi nhận đã đăng từ trạng thái trung gian; không từ cancelled; correctPublished chỉ cho bài đã đăng", async () => {
    const [[a], [b]] = await Promise.all([makePost(), makePost()]);
    const r = await P.recordPublished(admin, a, 1, { url: "https://fb.com/a", publishedAt: past() });
    expect(r).toMatchObject({ ok: true, data: { status: "published", dueState: "on_time" } });
    expect(await P.correctPublished(admin, b, 1, { url: "https://fb.com/b", publishedAt: past() })).toEqual({ ok: false, error: "invalid_transition" });
    const p = await advance(b, ["cancelled"]);
    expect(await P.recordPublished(admin, b, p.version, { url: "https://fb.com/b", publishedAt: past() })).toEqual({ ok: false, error: "invalid_transition" });
  });

  it("dueState: đăng sau ngày hẹn là late", async () => {
    const [id] = await makePost({ scheduledAt: new Date(Date.now() - 3 * DAY) });
    expect((await current(id)).dueState).toBe("overdue");
    const r = await P.recordPublished(admin, id, 1, { url: "https://fb.com/x", publishedAt: past() });
    expect(r).toMatchObject({ ok: true, data: { dueState: "late" } });
  });
});

/* ---------------- Luật bổ sung sau rà soát ---------------- */

const addChannel = (id: string, kind: string, name = id) =>
  sql`insert into channel (id, name, kind, language, product, active, sort_order) values (${id}, ${name}, ${kind}, 'vi', 'both', true, 50)`;
const pastIso = () => new Date(Date.now() - 60_000).toISOString();

describe("nhóm bài: mỗi kênh một bài", () => {
  it("createPosts từ chối kênh trùng", async () => {
    const t = new Date(Date.now() + DAY).toISOString();
    const r = await P.createPosts(admin, {
      title: "x", pillar: "guide", product: "both", assetIds: [],
      targets: [{ channelId: "facebook-page", scheduledAt: t }, { channelId: "website-sg", scheduledAt: t }, { channelId: "facebook-page", scheduledAt: t }],
    });
    expect(r).toEqual({ ok: false, error: "invalid_input", fields: { "targets.2.channelId": ["duplicate"] } });
    expect((await sql`select count(*)::int as n from post`)[0].n).toBe(0);
  });

  it("updatePost không cho trùng kênh với bài cùng nhóm (bỏ qua bài huỷ); khôi phục bài huỷ cũng bị chặn", async () => {
    await addChannel("linkedin-page", "linkedin", "LinkedIn VietCham");
    const [a, b] = await makePost({ channels: ["facebook-page", "website-sg"] });
    expect(await P.updatePost(admin, b, 1, { channelId: "facebook-page" })).toEqual({ ok: false, error: "invalid_input", fields: { channelId: ["taken_in_group"] } });
    // huỷ a: kênh của a được dùng lại
    await advance(a, ["cancelled"]);
    expect(await P.updatePost(admin, b, 1, { channelId: "facebook-page" })).toMatchObject({ ok: true, data: { channel: { id: "facebook-page" } } });
    // khôi phục a (facebook-page) giờ đụng b
    const pa = await current(a);
    expect(await P.transitionPost(admin, a, pa.version, "planned")).toEqual({ ok: false, error: "invalid_input", fields: { channelId: ["taken_in_group"] } });
    expect(await P.updatePost(admin, b, 2, { channelId: "linkedin-page" })).toMatchObject({ ok: true });
    expect(await P.transitionPost(admin, a, pa.version, "planned")).toMatchObject({ ok: true, data: { status: "planned" } });
  });

  it("hai bài cùng nhóm đồng thời chuyển sang cùng một kênh: chỉ một được", async () => {
    await addChannel("linkedin-page", "linkedin");
    for (let i = 0; i < 5; i++) {
      const [a, b] = await makePost({ channels: ["facebook-page", "website-sg"] });
      const rs = await Promise.all([
        P.updatePost(admin, a, 1, { channelId: "linkedin-page" }),
        P.updatePost(admin2, b, 1, { channelId: "linkedin-page" }),
      ]);
      expect(rs.filter((r) => r.ok).length).toBe(1);
      expect(rs.filter((r) => !r.ok && r.error === "invalid_input").length).toBe(1);
    }
  });
});

describe("ngày giờ: chỉ ngày có thật, năm 2020-2100", () => {
  it("lịch đăng, giờ đăng, tham số tuần", async () => {
    const base = { title: "x", pillar: "guide" as const, product: "both" as const, assetIds: [] };
    for (const at of ["2026-02-30T09:00:00+07:00", "2027-02-29T09:00:00+07:00", "2019-12-31T09:00:00+07:00", "2101-01-01T09:00:00+07:00", "9999-12-31T09:00:00+07:00", "2027-01-04T24:00:00+07:00", "2027-01-04T09:61:00Z"]) {
      expect(await P.createPosts(admin, { ...base, targets: [{ channelId: "facebook-page", scheduledAt: at }] })).toMatchObject({ ok: false, error: "invalid_input" });
    }
    expect((await P.createPosts(admin, { ...base, targets: [{ channelId: "facebook-page", scheduledAt: "2028-02-29T09:00:00+07:00" }] })).ok).toBe(true);
    const [id] = await makePost();
    expect(await P.updatePost(admin, id, 1, { scheduledAt: "2026-02-30T09:00:00+07:00" })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await P.recordPublished(admin, id, 1, { url: "https://x.vn/1", publishedAt: "2026-02-29T09:00:00+07:00" })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await P.recordPublished(admin, id, 1, { url: "https://x.vn/1", publishedAt: "2019-06-01T09:00:00+07:00" })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await R.closeWeek(admin, "9999-10-11")).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await R.getClosedReport("9999-10-11")).toBeNull();
    expect((await R.getWeekReport("9999-10-11")).weekStart).toBe(weekStartOf(new Date()));
  });

  it("dữ liệu cũ ngoài khoảng năm không làm hỏng trang chi tiết và danh sách", async () => {
    const [id] = await makePost();
    await sql`update post set scheduled_at = '9999-12-31T02:00:00Z' where id = ${id}`;
    expect((await P.getPost(id))!.post.dueState).toBe("upcoming");
    expect((await P.listPosts({ assigneeId: ids.lan })).length).toBe(1);
  });
});

describe("lịch sử ghi rõ cũ → mới", () => {
  it("created ghi kênh, người phụ trách, lịch; đổi kênh, người, tư liệu ghi tên", async () => {
    const when = fromVn("2027-03-01", "09:30");
    const [id] = await makePost({ scheduledAt: when });
    let ev = (await P.getPost(id))!.events;
    expect(ev[0]).toMatchObject({ type: "created" });
    expect(ev[0].note).toBe("Kênh đăng: Facebook fanpage · Người phụ trách: Lan · Lịch đăng: 2027-03-01 09:30");
    const r = await P.updatePost(admin, id, 1, { channelId: "website-sg", assigneeId: ids.minh, assetIds: [ids.asset2], title: "Mới" });
    expect(r.ok).toBe(true);
    ev = (await P.getPost(id))!.events;
    const note = (t: string) => ev.find((e) => e.type === t)?.note;
    expect(note("edited")).toBe("Kênh đăng: Facebook fanpage → vietcham.org.sg · Ngôn ngữ: Tiếng Việt → Tiếng Anh · Đã sửa: Tiêu đề");
    expect(note("assigned")).toBe("Người phụ trách: Lan → Minh");
    expect(note("media_changed")).toBe("Tư liệu: thêm anh2.jpg; bỏ anh1.jpg");
    await P.updatePost(admin, id, 2, { assigneeId: null });
    ev = (await P.getPost(id))!.events;
    expect(ev[0].note).toBe("Người phụ trách: Minh → Chưa giao");
    const [unassigned] = await makePost({ assigneeId: null, scheduledAt: when });
    expect((await P.getPost(unassigned))!.events[0].note).toContain("Người phụ trách: Chưa giao");
  });
});

describe("khôi phục bài huỷ", () => {
  it("xoá ghi chú yêu cầu sửa cũ", async () => {
    const [id] = await makePost();
    let p = await advance(id, ["in_progress", "in_review", "changes_requested"]);
    expect(p.reviewNote).toBe("Sửa đoạn mở bài");
    p = await advance(id, ["cancelled"]);
    expect(p.reviewNote).toBe("Sửa đoạn mở bài");
    const r = await P.transitionPost(admin, id, p.version, "planned");
    expect(r).toMatchObject({ ok: true, data: { status: "planned", reviewNote: null } });
    expect((await P.getPost(id))!.events.some((e) => e.toStatus === "changes_requested" && e.note === "Sửa đoạn mở bài")).toBe(true);
  });
});

describe("bằng chứng đã đăng cho email / zalo", () => {
  it("không có link thì bắt buộc ghi chú; kênh khác vẫn cần link", async () => {
    await addChannel("email", "email", "Email nuôi lead");
    const [e] = await makePost({ channels: ["email"] });
    expect(await P.recordPublished(admin, e, 1, { url: "", publishedAt: pastIso() })).toMatchObject({ ok: false, error: "missing_url" });
    expect(await P.recordPublished(admin, e, 1, { publishedAt: pastIso(), note: "  " })).toMatchObject({ ok: false, error: "missing_url" });
    const r = await P.recordPublished(admin, e, 1, { url: null, publishedAt: pastIso(), note: "Mailchimp chiến dịch #12, 340 người nhận" });
    expect(r).toMatchObject({ ok: true, data: { status: "published", publishedUrl: null } });
    expect((await P.getPost(e))!.events[0].note).toContain("Ghi chú: Mailchimp chiến dịch #12, 340 người nhận");
    // sửa: bỏ trống link vẫn phải có ghi chú
    expect(await P.correctPublished(admin, e, 2, { url: "", publishedAt: pastIso() })).toMatchObject({ ok: false, error: "missing_url" });
    expect(await P.correctPublished(admin, e, 2, { url: "https://mailchi.mp/abc", publishedAt: pastIso(), note: "Thêm link lưu trữ" })).toMatchObject({ ok: true, data: { publishedUrl: "https://mailchi.mp/abc" } });
    expect((await P.getPost(e))!.events[0]).toMatchObject({ type: "publish_corrected" });
    expect((await P.getPost(e))!.events[0].note).toContain("Ghi chú: Thêm link lưu trữ");

    const [f] = await makePost();
    expect(await P.recordPublished(admin, f, 1, { publishedAt: pastIso(), note: "đã đăng" })).toMatchObject({ ok: false, error: "missing_url" });
  });
});

describe("revertPublished", () => {
  it("admin đưa bài đăng nhầm về approved, xoá thông tin đăng, giữ link cũ trong lịch sử", async () => {
    const [id] = await makePost();
    expect(await P.revertPublished(admin, id, 1, "nhầm")).toEqual({ ok: false, error: "invalid_transition" });
    expect((await P.recordPublished(admin, id, 1, { url: "https://fb.com/nham", publishedAt: pastIso(), externalId: "ext-1" })).ok).toBe(true);
    expect(await P.revertPublished(lan, id, 2, "nhầm")).toEqual({ ok: false, error: "forbidden" });
    expect(await P.revertPublished(admin, id, 2, "  ")).toMatchObject({ ok: false, error: "invalid_input", fields: { note: ["required"] } });
    expect(await P.revertPublished(admin, id, 1, "nhầm")).toEqual({ ok: false, error: "conflict" });
    const r = await P.revertPublished(admin, id, 2, "Ghi nhầm bài khác");
    expect(r).toMatchObject({ ok: true, data: { status: "approved", publishedAt: null, publishedUrl: null, publishedBy: null, version: 3 } });
    const row = (await sql`select published_via, external_id from post where id = ${id}`)[0];
    expect(row).toEqual({ published_via: null, external_id: null });
    const ev = (await P.getPost(id))!.events[0];
    expect(ev).toMatchObject({ type: "status_changed", fromStatus: "published", toStatus: "approved" });
    expect(ev.note).toContain("Ghi nhầm bài khác");
    expect(ev.note).toContain("https://fb.com/nham");
    // ghi nhận lại được
    expect((await P.recordPublished(lan, id, 3, { url: "https://fb.com/dung", publishedAt: pastIso() })).ok).toBe(true);
  });
});

describe("getPost đọc một snapshot nhất quán", () => {
  it("lệnh ghi commit giữa lúc getPost đang đọc: không thấy bài planned cạnh event published", async () => {
    const [id] = await makePost();
    let release!: () => void;
    const go = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const lockTaken = new Promise<void>((r) => (locked = r));
    // Giao dịch khác khoá bảng post_event: getPost đọc xong bài rồi dừng ở câu đọc lịch sử.
    const writer = sql.begin(async (tx) => {
      await tx`lock table post_event in access exclusive mode`;
      locked();
      await go;
      await tx`update post set status = 'published', version = 2, published_at = now(), published_url = 'https://x.vn/1' where id = ${id}`;
      await tx`insert into post_event (post_id, type, from_status, to_status) values (${id}, 'published', 'planned', 'published')`;
    });
    await lockTaken;
    const reading = P.getPost(id);
    const deadline = Date.now() + 10_000;
    for (;;) {
      const w = await sql`select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock' and query ilike '%from "post_event"%'`;
      if (w[0].n > 0) break;
      if (Date.now() > deadline) throw new Error("getPost không dừng ở câu đọc lịch sử");
      await new Promise((r) => setTimeout(r, 20));
    }
    release();
    await writer;
    const g = (await reading)!;
    expect(g.post).toMatchObject({ status: "planned", version: 1 });
    expect(g.events.map((e) => e.type)).toEqual(["created"]);
    expect((await P.getPost(id))!.post.status).toBe("published");
  });
});

/* ---------------- Ghi đồng thời ---------------- */

describe("khoá lạc quan với ghi đồng thời thật", () => {
  it("10 lệnh sửa cùng version chạy song song: đúng 1 thắng", async () => {
    const [id] = await makePost();
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, i) => P.updatePost(admin, id, 1, { title: `Tiêu đề ${i}` })),
    );
    const wins = results.filter((r) => r.ok);
    expect(wins.length).toBe(1);
    expect(results.filter((r) => !r.ok && r.error === "conflict").length).toBe(9);
    const p = await current(id);
    expect(p.version).toBe(2);
    expect(p.title).toBe((wins[0] as { data: { title: string } }).data.title);
    expect(await eventCount(id)).toBe(2);
  });

  it("lệnh đã qua bước đọc version vẫn thua nếu dòng đổi trước khi nó UPDATE (UPDATE có điều kiện là chốt chặn)", async () => {
    const [id] = await makePost();
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let locked!: () => void;
    const lockTaken = new Promise<void>((r) => (locked = r));
    // Giao dịch khác giữ khoá dòng và tăng version nhưng chưa commit: updatePost đọc được version 1 (đã commit)
    const other = sql.begin(async (tx) => {
      await tx`update post set version = version + 1, title = 'Người khác' where id = ${id}`;
      locked();
      await held;
    });
    await lockTaken;
    const pending = P.updatePost(admin, id, 1, { title: "Của tôi" });
    // Chờ tới khi đúng câu UPDATE có điều kiện của updatePost đang đợi khoá dòng (nghĩa là bước đọc version 1 đã qua).
    const deadline = Date.now() + 10_000;
    for (;;) {
      const waiting = await sql`select count(*)::int as n from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock' and query ilike 'update "post"%' and query ilike '%"version" = $%'`;
      if (waiting[0].n > 0) break;
      if (Date.now() > deadline) throw new Error("updatePost không chờ khoá dòng trong 10 giây");
      await new Promise((r) => setTimeout(r, 20));
    }
    release();
    await other;
    expect(await pending).toEqual({ ok: false, error: "conflict" });
    const p = await current(id);
    expect(p).toMatchObject({ title: "Người khác", version: 2 });
    expect(await eventCount(id)).toBe(1); // không có event nào của lệnh thua
  });

  it("các lệnh khác loại song song (duyệt, yêu cầu sửa, huỷ, ghi nhận đăng): đúng 1 thắng", async () => {
    for (let round = 0; round < 5; round++) {
      const [id] = await makePost();
      const p = await advance(id, ["in_progress", "in_review"]);
      const v = p.version;
      const results = await Promise.all([
        P.transitionPost(admin, id, v, "approved"),
        P.transitionPost(admin2, id, v, "changes_requested", "Sửa"),
        P.transitionPost(admin2, id, v, "cancelled"),
        P.recordPublished(admin, id, v, { url: "https://fb.com/x", publishedAt: new Date(Date.now() - 1000).toISOString() }),
        P.updatePost(admin2, id, v, { caption: "song song" }),
      ]);
      expect(results.filter((r) => r.ok).length).toBe(1);
      expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.error === "conflict")).toBe(true);
      expect((await current(id)).version).toBe(v + 1);
      expect(await eventCount(id)).toBe(v + 1);
    }
  });
});

/* ---------------- Báo cáo tuần ---------------- */

describe("reports", () => {
  it("chốt tuần đóng băng số liệu; chốt lần hai conflict; cập nhật tính lại số liệu và ghi chú", async () => {
    const now = new Date();
    const week = weekStartOf(now);
    const [id] = await makePost({ scheduledAt: fromVn(week, "00:01") });
    expect(await R.closeWeek(lan, week)).toEqual({ ok: false, error: "forbidden" });
    expect(await R.closeWeek(admin, addDays(week, 1))).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await R.closeWeek(admin, "rác")).toMatchObject({ ok: false, error: "invalid_input" });

    const c = await R.closeWeek(admin, week, { highlights: "Tốt", issues: "", nextWeek: "Tiếp tục" });
    expect(c).toMatchObject({ ok: true, data: { weekStart: week, highlights: "Tốt", issues: null, closedBy: { id: ids.admin } } });
    if (!c.ok) return;
    expect(c.data.report.totals.planned).toBe(1);
    expect(c.data.report.totals.published).toBe(0);
    expect(await R.closeWeek(admin, week)).toEqual({ ok: false, error: "conflict" });

    // Sửa bài sau khi chốt: báo cáo chốt giữ nguyên, số liệu sống thay đổi
    expect((await P.recordPublished(admin, id, 1, { url: "https://fb.com/1", publishedAt: new Date(Date.now() - 1000).toISOString() })).ok).toBe(true);
    expect((await R.getClosedReport(week))!.report.totals.published).toBe(0);
    expect((await R.getWeekReport(week)).totals.published).toBe(1);
    expect((await R.listClosedReports()).map((x) => x.weekStart)).toEqual([week]);

    const seenAt = c.data.closedAt.toISOString();
    const notes = { highlights: "Tốt hơn", nextWeek: "Tiếp tục" };
    expect(await R.recloseWeek(lan, week, seenAt, notes)).toEqual({ ok: false, error: "forbidden" });
    expect(await R.recloseWeek(admin, week, "rác", notes)).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await R.recloseWeek(admin, addDays(week, -7), seenAt, notes)).toEqual({ ok: false, error: "not_found" });
    expect(await R.recloseWeek(admin, week, new Date(c.data.closedAt.getTime() - 5).toISOString(), notes)).toEqual({ ok: false, error: "conflict" });
    // Lệnh bị từ chối không đổi gì
    expect(await R.getClosedReport(week)).toMatchObject({ highlights: "Tốt", report: { totals: { published: 0 } } });
    expect(await R.recloseWeek(admin2, week, seenAt, notes)).toMatchObject({
      ok: true,
      data: { highlights: "Tốt hơn", nextWeek: "Tiếp tục", closedBy: { id: ids.admin2 }, report: { totals: { published: 1 } } },
    });
    expect((await R.getClosedReport(week))!.posts[0].publishedUrl).toBe("https://fb.com/1");
  });

  it("chốt tuần đóng băng cả danh sách bài (kể cả bài hẹn tuần khác đăng trong tuần)", async () => {
    const week = weekStartOf(new Date());
    const [a] = await makePost({ scheduledAt: fromVn(week, "00:01") });
    const [b] = await makePost({ scheduledAt: fromVn(addDays(week, -3), "09:00") }); // hẹn tuần trước
    expect((await P.recordPublished(admin, b, 1, { url: "https://x.vn/b", publishedAt: new Date(Date.now() - 1000).toISOString() })).ok).toBe(true);
    const c = await R.closeWeek(admin, week);
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    expect(c.data.posts.map((x) => [x.id, x.carriedOver, x.status])).toEqual([
      [b, true, "published"],
      [a, false, "planned"],
    ]);
    expectRowsMatchReport(c.data.report, c.data.posts);
    const frozen = c.data.posts;

    // đổi bài sau khi chốt: bản chốt giữ nguyên, bản sống thay đổi
    await P.updatePost(admin, a, 1, { title: "Tiêu đề mới" });
    await P.recordPublished(admin, a, 2, { url: "https://x.vn/a", publishedAt: new Date(Date.now() - 1000).toISOString() });
    const closed = await R.getClosedReport(week);
    expect(closed!.posts).toEqual(frozen);
    expect((await R.listClosedReports())[0].posts).toEqual(frozen);
    const live = await R.getWeekPostRows(week);
    expect(live.find((x) => x.id === a)).toMatchObject({ title: "Tiêu đề mới", status: "published" });
    const snap = await R.getWeekSnapshot(week);
    expectRowsMatchReport(snap.report, snap.posts);
    // CSV tuần đã chốt dùng danh sách đóng băng
    const csv = R.weekReportCsv(closed!.report, closed!.posts);
    expect(csv).toContain("Chi phí mở công ty Singapore 2027");
    expect(csv).not.toContain("Tiêu đề mới");
  });

  it("báo cáo chốt dạng cũ (snapshot chỉ là WeekReport) vẫn đọc được: posts = []", async () => {
    const week = "2026-11-09";
    const legacy = await R.getWeekReport(week);
    await sql`insert into weekly_report (week_start, snapshot, closed_by_id) values (${week}, ${JSON.stringify(legacy)}::jsonb, ${ids.admin})`;
    const c = await R.getClosedReport(week);
    expect(c).toMatchObject({ weekStart: week, posts: [], report: { weekStart: week, totals: legacy.totals } });
    expect((await R.listClosedReports()).map((x) => [x.weekStart, x.posts.length])).toEqual([[week, 0]]);
    expect(R.weekReportCsv(c!.report, c!.posts).startsWith("\uFEFF")).toBe(true);
    expect((await sql`select count(*)::int as n from weekly_report`)[0].n).toBe(1);
  });

  it("cập nhật từ form cũ không ghi đè bản mới của người khác; closed_at có micro giây vẫn khớp", async () => {
    const week = weekStartOf(new Date());
    const v1 = await R.closeWeek(admin, week, { highlights: "Bản 1" });
    expect(v1.ok).toBe(true);
    if (!v1.ok) return;
    const seenByA = v1.data.closedAt.toISOString();
    await new Promise((r) => setTimeout(r, 5));
    expect((await R.recloseWeek(admin2, week, seenByA, { highlights: "Bản 2" })).ok).toBe(true);
    // A lưu từ trang cũ: conflict, bản 2 còn nguyên
    expect(await R.recloseWeek(admin, week, seenByA, { highlights: "Bản cũ" })).toEqual({ ok: false, error: "conflict" });
    expect((await R.getClosedReport(week))!.highlights).toBe("Bản 2");

    // closed_at do Postgres tạo (micro giây), JS đọc ra mili giây
    const old = "2026-11-16";
    await sql`insert into weekly_report (week_start, snapshot, closed_at) values (${old}, '{}'::jsonb, '2026-11-20 10:00:00.123456+00')`;
    const seen = await closedAtOf(old);
    expect(seen).toBe("2026-11-20T10:00:00.123Z");
    expect(await R.recloseWeek(admin, old, seen, {})).toMatchObject({ ok: true, data: { weekStart: old } });
  });

  it("chốt tuần chưa kết thúc (kể cả tuần sau) được; hai lệnh chốt đồng thời chỉ một thắng", async () => {
    const next = addDays(weekStartOf(new Date()), 7);
    const rs = await Promise.all([R.closeWeek(admin, next), R.closeWeek(admin2, next), R.closeWeek(admin, next)]);
    expect(rs.filter((r) => r.ok).length).toBe(1);
    expect(rs.filter((r) => !r.ok && r.error === "conflict").length).toBe(2);
    expect(await R.getClosedReport("abc")).toBeNull();
  });

  it("getWeekReport: kênh tắt chỉ hiện khi có bài; mục tiêu tháng theo ngày đăng thật", async () => {
    const week = "2026-11-02"; // tuần đã qua
    await sql`insert into post (title, channel_id, pillar, product, language, status, scheduled_at, published_at, published_url) values
      ('a', 'facebook-page', 'guide', 'singapore', 'vi', 'published', ${fromVn("2026-11-02", "09:00").toISOString()}, ${fromVn("2026-11-02", "10:00").toISOString()}, 'https://x.vn/a'),
      ('b', 'facebook-page', 'proof', 'singapore', 'vi', 'approved', ${fromVn("2026-11-03", "09:00").toISOString()}, null, null),
      ('c', 'website-sg', 'guide', 'vietnam', 'en', 'published', ${fromVn("2026-10-20", "09:00").toISOString()}, ${fromVn("2026-11-01", "23:00").toISOString()}, 'https://x.vn/c'),
      ('d', 'website-sg', 'guide', 'vietnam', 'en', 'published', ${fromVn("2026-11-20", "09:00").toISOString()}, ${fromVn("2026-11-05", "09:00").toISOString()}, 'https://x.vn/d'),
      ('e', 'facebook-page', 'guide', 'singapore', 'vi', 'cancelled', ${fromVn("2026-11-04", "09:00").toISOString()}, null, null)`;
    let r = await R.getWeekReport(week);
    expect(r.channels.map((c) => c.channel.id)).toEqual(["facebook-page", "website-sg"]);
    const fb = r.channels[0];
    expect(fb).toMatchObject({ planned: 2, published: 1, onTime: 1, overdue: 1, actualInWeek: 1, target: { period: "week", actual: 1 } });
    const web = r.channels[1];
    expect(web).toMatchObject({ planned: 0, actualInWeek: 1, target: { period: "month", actual: 2 } }); // c đăng CN 01/11 (tuần trước, cùng tháng 11), d đăng 05/11
    expect(r.onTimeRate).toBeCloseTo(0.5);

    await sql`insert into post (title, channel_id, pillar, product, language, status, scheduled_at) values
      ('f', 'old', 'guide', 'singapore', 'vi', 'planned', ${fromVn("2026-11-06", "09:00").toISOString()})`;
    r = await R.getWeekReport(week);
    expect(r.channels.map((c) => c.channel.id)).toEqual(["facebook-page", "website-sg", "old"]);
    const rows = await R.getWeekPostRows(week);
    expect(rows.map((x) => [x.title, x.carriedOver])).toEqual([
      ["a", false],
      ["b", false],
      ["f", false],
      ["d", true], // hẹn 20/11, đăng 05/11
    ]);
    expectRowsMatchReport(r, rows);
    expect(r.members).toEqual([expect.objectContaining({ member: null, planned: 3 })]);
  });
});

/* ---------------- Kênh và thành viên ---------------- */

describe("admin", () => {
  it("updateChannel: chỉ admin, kiểm mục tiêu, id lạ not_found", async () => {
    expect(await upChannel(lan, "facebook-page", { targetMin: 1 })).toEqual({ ok: false, error: "forbidden" });
    expect(await upChannel(admin, "khong-co", { targetMin: 1 })).toEqual({ ok: false, error: "not_found" });
    expect(await upChannel(admin, "facebook-page", { targetMin: 5, targetMax: 4 })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await upChannel(admin, "facebook-page", { url: "javascript:x" })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await A.updateChannel(admin, "facebook-page", { id: "x" } as never, {})).toMatchObject({ ok: false, error: "invalid_input" });
    const r = await upChannel(admin, "facebook-page", { targetMin: 2, targetMax: 5, url: "https://fb.com/vietcham", active: false });
    expect(r).toMatchObject({ ok: true, data: { targetMin: 2, targetMax: 5, url: "https://fb.com/vietcham", active: false } });
    expect((await A.listChannels({ activeOnly: true })).map((c) => c.id)).toEqual(["website-sg"]);
    expect((await A.listChannels()).map((c) => c.id)).toEqual(["facebook-page", "website-sg", "old"]);
  });

  it("addMember: email chữ thường, trùng email báo invalid_input", async () => {
    expect(await A.addMember(lan, { email: "x@vcc.vn", name: "X", role: "editor" })).toEqual({ ok: false, error: "forbidden" });
    const r = await A.addMember(admin, { email: "  Hoa@VCC.vn ", name: "Hoa", role: "editor" });
    expect(r).toMatchObject({ ok: true, data: { email: "hoa@vcc.vn", role: "editor", active: true } });
    expect(await A.addMember(admin, { email: "HOA@vcc.vn", name: "Hoa 2", role: "admin" })).toMatchObject({ ok: false, error: "invalid_input", fields: { email: ["taken"] } });
    expect(await A.addMember(admin, { email: "khong-phai-email", name: "X", role: "editor" })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await A.addMember(admin, { email: "y@vcc.vn", name: "Y", role: "owner" as never })).toMatchObject({ ok: false, error: "invalid_input" });
  });

  it("updateMember: không hạ hoặc khoá admin cuối cùng", async () => {
    expect(await upMember(lan, ids.minh, { role: "admin" })).toEqual({ ok: false, error: "forbidden" });
    expect(await upMember(admin, "abc", { name: "x" })).toEqual({ ok: false, error: "not_found" });
    expect((await upMember(admin, ids.admin2, { active: false })).ok).toBe(true);
    expect(await upMember(admin, ids.admin, { role: "editor" })).toEqual({ ok: false, error: "last_admin" });
    expect(await upMember(admin, ids.admin, { active: false })).toEqual({ ok: false, error: "last_admin" });
    expect((await upMember(admin, ids.admin, { name: "Sếp mới" })).ok).toBe(true);
    expect((await upMember(admin, ids.lan, { role: "admin" })).ok).toBe(true);
    expect((await upMember(admin, ids.admin, { role: "editor" })).ok).toBe(true);
    expect((await A.listMembers({ activeOnly: true })).filter((m) => m.role === "admin").map((m) => m.id)).toEqual([ids.lan]);
  });

  it("hai admin hạ quyền nhau cùng lúc: còn lại ít nhất một admin", async () => {
    for (let i = 0; i < 5; i++) {
      await sql`update member set role = 'admin', active = true where id in (${ids.admin}, ${ids.admin2})`;
      const rs = await Promise.all([
        upMember(admin, ids.admin2, { role: "editor" }),
        upMember(admin2, ids.admin, { role: "editor" }),
      ]);
      expect(rs.filter((r) => r.ok).length).toBe(1);
      expect(rs.filter((r) => !r.ok && r.error === "last_admin").length).toBe(1);
      const n = (await sql`select count(*)::int as n from member where role = 'admin' and active`)[0].n;
      expect(n).toBe(1);
    }
  });

  it("form thành viên cũ: lệch giá trị đã thấy thì conflict, không trả lại quyền admin", async () => {
    // A hạ quyền Phó; B vẫn mở form cũ (role admin) và lưu đổi tên
    expect((await A.updateMember(admin, ids.admin2, { role: "editor" }, { role: "admin" })).ok).toBe(true);
    expect(await A.updateMember(admin, ids.admin2, { name: "Phó mới" }, { name: "Phó", role: "admin" })).toEqual({ ok: false, error: "conflict" });
    expect((await sql`select role, name from member where id = ${ids.admin2}`)[0]).toEqual({ role: "editor", name: "Phó" });
    // chỉ gửi trường đổi + giá trị đã thấy của chính trường đó: được
    expect(await A.updateMember(admin, ids.admin2, { name: "Phó mới" }, { name: "Phó" })).toMatchObject({ ok: true, data: { name: "Phó mới", role: "editor" } });
    // thiếu expected cho trường trong patch, hoặc trường lạ: invalid_input
    expect(await A.updateMember(admin, ids.admin2, { name: "X" }, {})).toMatchObject({ ok: false, error: "invalid_input", fields: { "expected.name": ["required"] } });
    expect(await A.updateMember(admin, ids.admin2, { name: "X" }, { name: "Phó mới", chucVu: "x" } as never)).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await A.updateMember(admin, ids.admin2, { name: "X" }, null as never)).toMatchObject({ ok: false, error: "invalid_input" });
  });

  it("chức danh: thêm, sửa, xoá; không đụng tới quyền; form cũ thì conflict", async () => {
    const id = ids.admin2;
    expect(await A.updateMember(admin, id, { title: "  Giám đốc " }, { title: null })).toMatchObject({ ok: true, data: { title: "Giám đốc", role: "admin" } });
    expect(await A.updateMember(admin, id, { title: "Khác" }, { title: null })).toEqual({ ok: false, error: "conflict" });
    expect(await A.updateMember(admin, id, { title: " " }, { title: "Giám đốc" })).toMatchObject({ ok: true, data: { title: null, role: "admin" } });
    expect(await A.updateMember(admin, id, { title: "x".repeat(61) }, { title: null })).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await A.addMember(admin, { email: "moi@vcc.vn", name: "Mới", role: "editor", title: "Thiết kế" })).toMatchObject({ ok: true, data: { title: "Thiết kế", role: "editor" } });
  });

  it("form kênh cũ: lệch giá trị đã thấy thì conflict, không hoàn tác thay đổi của người khác", async () => {
    // A tắt kênh và đổi mục tiêu
    expect((await A.updateChannel(admin, "facebook-page", { active: false, targetMin: 2, targetMax: 3 }, { active: true, targetMin: 3, targetMax: 4 })).ok).toBe(true);
    // B lưu ghi chú từ form cũ, gửi cả form như trước: conflict
    expect(await A.updateChannel(admin, "facebook-page", { note: "Ghi chú", active: true, targetMin: 3, targetMax: 4 }, { note: null, active: true, targetMin: 3, targetMax: 4 })).toEqual({ ok: false, error: "conflict" });
    // chỉ trường đổi: được, giữ thay đổi của A
    const r = await A.updateChannel(admin, "facebook-page", { note: "Ghi chú" }, { note: "" });
    expect(r).toMatchObject({ ok: true, data: { note: "Ghi chú", active: false, targetMin: 2, targetMax: 3 } });
    expect(await A.updateChannel(admin, "facebook-page", { note: "Khác" }, { note: "Cũ" })).toEqual({ ok: false, error: "conflict" });
  });
});

/** Mọi con số của báo cáo dựng lại được từ danh sách bài (bản DB của kiểm tra trong metrics.test.ts). */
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
}

describe("đổi email thành viên", () => {
  it("giữ nguyên id và bài đã giao, xoá phiên của email cũ, chặn trùng và form cũ", async () => {
    const added = await A.addMember(admin, { email: "tam@chua-co-email.invalid", name: "Tâm", role: "editor" });
    if (!added.ok) throw new Error("addMember");
    const { id } = added.data;
    const [post] = await makePost({ assigneeId: id });
    await sql`insert into "user" (id, name, email) values ('u-tam', 'Tâm', 'tam@chua-co-email.invalid')`;
    const seen = { email: "tam@chua-co-email.invalid" };

    expect(await A.updateMember(lan, id, { email: "tam@vcc.vn" }, seen)).toEqual({ ok: false, error: "forbidden" });
    expect(await A.updateMember(admin, id, { email: "PHO@vcc.vn" }, seen)).toEqual({ ok: false, error: "invalid_input", fields: { email: ["taken"] } });
    expect(await A.updateMember(admin, id, { email: "sai" }, seen)).toMatchObject({ ok: false, error: "invalid_input" });
    expect(await A.updateMember(admin, id, { email: "Tam@VCC.vn" }, seen)).toMatchObject({ ok: true, data: { id, email: "tam@vcc.vn" } });
    expect(await A.updateMember(admin, id, { email: "khac@vcc.vn" }, seen)).toEqual({ ok: false, error: "conflict" });

    expect((await P.getPost(post))!.post.assignee).toMatchObject({ id, email: "tam@vcc.vn" });
    expect((await sql`select count(*)::int as n from "user" where id = 'u-tam'`)[0].n).toBe(0);
  });
});
