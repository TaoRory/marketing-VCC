import { withTestDb } from "@/server/drive/test-db";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";
import type { Actor } from "@/domain/types";
import type { DriveFile, DriveSource } from "@/server/drive/source";

const mocks = vi.hoisted(() => ({ actor: null as Actor | null, source: null as DriveSource | null }));
vi.mock("@/server/session", () => ({ getActor: async () => mocks.actor }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/server/drive/source", async (original) => ({
  ...(await original<typeof import("@/server/drive/source")>()),
  getDriveSource: async () => mocks.source,
}));

import { GET as download } from "@/app/api/media/[id]/download/route";
import { GET as thumb } from "@/app/api/media/[id]/route";
import { POST as cron } from "@/app/api/cron/drive-sync/route";
import { syncDrive as syncFrom } from "@/server/drive/sync";
import { getAssetsByIds, lastSync, listAssets, syncDrive, syncDriveAction } from "@/server/library";

withTestDb();

const file = (id: string, over: Partial<DriveFile> = {}): DriveFile => ({
  id,
  name: `${id}.png`,
  mimeType: "image/png",
  sizeBytes: 5,
  folderPath: "",
  webViewLink: null,
  createdAt: null,
  modifiedAt: new Date("2027-01-01T00:00:00Z"),
  ...over,
});
const sourceOf = (list: DriveSource["list"]): DriveSource => ({
  list,
  thumbnail: async (id) => (id === "co-anh" ? { body: new Response("img").body!, contentType: "image/png" } : null),
  open: async (_id, range) =>
    range
      ? { status: 206, body: new Response("he").body, contentLength: "2", contentRange: "bytes 0-1/5" }
      : { status: 200, body: new Response("hello").body, contentLength: "5", contentRange: null },
});
const sync = (...files: DriveFile[]) => syncFrom(sourceOf(async () => files));
const assets = async () => new Map((await db.select().from(schema.mediaAsset)).map((a) => [a.driveFileId, a]));
const ADMIN: Actor = { id: "1", name: "Sếp", email: "sep@example.com", role: "admin" };

beforeEach(() => {
  mocks.actor = null;
  mocks.source = null;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("đồng bộ", () => {
  it("thêm, cập nhật, đánh dấu mất, và bỏ dấu khi file trở lại", async () => {
    expect(await sync(file("a"), file("b"))).toEqual({ ok: true, data: { added: 2, updated: 0, missing: 0 } });
    const before = await assets();
    expect(await sync(file("a", { name: "mới.png" }))).toEqual({ ok: true, data: { added: 0, updated: 1, missing: 1 } });
    let now = await assets();
    expect(now.get("a")).toMatchObject({ id: before.get("a")!.id, name: "mới.png", missingAt: null });
    const firstMissing = now.get("b")!.missingAt;
    expect(firstMissing).not.toBeNull();
    expect(await sync(file("a", { name: "mới.png" }))).toEqual({ ok: true, data: { added: 0, updated: 0, missing: 0 } });
    expect((await assets()).get("b")!.missingAt).toEqual(firstMissing);
    expect(await sync(file("a", { name: "mới.png" }), file("b"))).toEqual({ ok: true, data: { added: 0, updated: 1, missing: 0 } });
    now = await assets();
    expect(now.get("b")).toMatchObject({ id: before.get("b")!.id, missingAt: null });
    expect(await lastSync()).toMatchObject({ ok: true, updated: 1, error: null });
  });

  it("hỏng khi đang đọc Drive: không đổi gì, có ghi lượt lỗi", async () => {
    await sync(file("a"), file("b"));
    const before = await assets();
    const result = await syncFrom(sourceOf(async () => Promise.reject(new Error("mất mạng giữa chừng"))));
    expect(result).toEqual({ ok: false, error: "drive_failed" });
    expect(await assets()).toEqual(before);
    expect(await lastSync()).toMatchObject({ ok: false, error: "mất mạng giữa chừng" });
    expect(await sync(file("a"), file("b"))).toMatchObject({ ok: true });
  });

  it("file vắng ở lần đọc đầu nhưng có ở lần đọc lại thì không bị coi là mất", async () => {
    await sync(file("a"), file("b"), file("c"));
    const lists = [[file("a")], [file("b", { folderPath: "Mới" })]];
    const list = vi.fn(async () => lists.shift()!);
    expect(await syncFrom(sourceOf(list))).toEqual({ ok: true, data: { added: 0, updated: 1, missing: 1 } });
    expect(list).toHaveBeenCalledTimes(2);
    const now = await assets();
    expect(["a", "b", "c"].map((id) => now.get(id)!.missingAt !== null)).toEqual([false, false, true]);
    expect(now.get("b")!.folderPath).toBe("Mới");
    // Không có file mới mất thì chỉ đọc một lần, kể cả khi có file đã mất từ trước.
    const once = vi.fn(async () => [file("a"), file("b", { folderPath: "Mới" })]);
    await syncFrom(sourceOf(once));
    expect(once).toHaveBeenCalledTimes(1);
  });

  it("lần đọc lại bị hỏng, hoặc thư mục không xem được: không đánh dấu mất, có ghi lỗi", async () => {
    await sync(file("a"), file("b"));
    const before = await assets();
    const list = vi.fn<DriveSource["list"]>().mockResolvedValueOnce([file("a")]).mockRejectedValueOnce(new Error('không có quyền xem bên trong thư mục "Kín"'));
    expect(await syncFrom(sourceOf(list))).toEqual({ ok: false, error: "drive_failed" });
    expect(await assets()).toEqual(before);
    expect(await lastSync()).toMatchObject({ ok: false, missing: 0, error: 'không có quyền xem bên trong thư mục "Kín"' });
  });

  it("hỏng khi đang ghi: cả transaction quay lại", async () => {
    await sync(file("a"), file("b"));
    const before = await assets();
    // 501 file: lô đầu ghi được, lô hai vỡ vì kích thước không hợp lệ.
    const many = Array.from({ length: 500 }, (_, i) => file(`n${i}`));
    expect(await sync(...many, file("hong", { sizeBytes: Number.NaN }))).toEqual({ ok: false, error: "drive_failed" });
    expect(await assets()).toEqual(before);
    expect(await lastSync()).toMatchObject({ ok: false, missing: 0 });
  });

  it("mỗi lúc một lượt; lượt chết bị thay và không ghi đè được nữa", async () => {
    await sync(file("a"));
    let release!: (files: DriveFile[]) => void;
    const list = vi.fn<DriveSource["list"]>().mockImplementationOnce(() => new Promise((resolve) => (release = resolve))).mockResolvedValue([]);
    const slow = syncFrom(sourceOf(list));
    await vi.waitFor(() => expect(release).toBeTypeOf("function"));
    expect(await sync(file("a"))).toEqual({ ok: false, error: "conflict" });
    const open = (await db.select().from(schema.driveSyncRun)).find((r) => !r.finishedAt)!;
    await db.update(schema.driveSyncRun).set({ startedAt: new Date(Date.now() - 16 * 60_000) }).where(eq(schema.driveSyncRun.id, open.id));
    expect(await sync(file("a"), file("b"))).toMatchObject({ ok: true });
    release([]);
    expect(await slow).toEqual({ ok: false, error: "drive_failed" });
    expect([...(await assets()).values()].every((a) => a.missingAt === null)).toBe(true);
  });

  it("chưa cấu hình Drive; action chỉ dành cho quản lý", async () => {
    expect(await syncDrive()).toEqual({ ok: false, error: "drive_not_configured" });
    expect(await lastSync()).toBeNull();
    mocks.source = sourceOf(async () => []);
    expect(await syncDriveAction()).toEqual({ ok: false, error: "unauthenticated" });
    mocks.actor = { ...ADMIN, role: "editor" };
    expect(await syncDriveAction()).toEqual({ ok: false, error: "forbidden" });
    mocks.actor = ADMIN;
    expect(await syncDriveAction()).toMatchObject({ ok: true });
  });
});

describe("kho tư liệu", () => {
  const names = async (f: Parameters<typeof listAssets>[0]) => (await listAssets(f)).items.map((a) => a.name).sort();

  it("lọc theo thư mục con, tìm không dấu, đếm bài không tính bài huỷ", async () => {
    await sync(
      file("a", { name: "Hội thảo Đà Nẵng.png", folderPath: "2027/Tháng 1" }),
      file("b", { name: "100%_xong.pdf", mimeType: "application/pdf", folderPath: "2027" }),
      file("c", { name: "Ảnh nhóm".normalize("NFD"), folderPath: "20270/x_y" }),
      file("d", { name: "clip.mp4", mimeType: "video/mp4" }),
    );
    const all = await listAssets({});
    expect(all.total).toBe(4);
    expect(all.folders).toEqual(["2027", "2027/Tháng 1", "20270", "20270/x_y"]);
    expect(await names({ folder: "2027" })).toEqual(["100%_xong.pdf", "Hội thảo Đà Nẵng.png"]);
    expect(await names({ q: "hoi da nang" })).toEqual(["Hội thảo Đà Nẵng.png"]);
    expect(await names({ q: "HỘI THẢO" })).toEqual(["Hội thảo Đà Nẵng.png"]);
    expect(await names({ q: "ảnh" })).toHaveLength(1);
    expect(await names({ q: "%_" })).toEqual(["100%_xong.pdf"]);
    expect(await names({ q: "%" })).toEqual(["100%_xong.pdf"]);
    expect(await names({ kind: "video" })).toEqual(["clip.mp4"]);
    expect((await listAssets({ pageSize: 3, page: 2 })).items).toHaveLength(1);

    const rows = await assets();
    const [a, b] = [rows.get("a")!.id, rows.get("b")!.id];
    await db.insert(schema.channel).values({ id: "fb", name: "FB", kind: "facebook", language: "vi", product: "both" });
    const base = { title: "t", channelId: "fb", pillar: "guide", product: "both", language: "vi", scheduledAt: new Date() } as const;
    const posts = await db.insert(schema.post).values([base, base, { ...base, status: "cancelled" }]).returning();
    await db.insert(schema.postMedia).values([
      { postId: posts[0].id, assetId: a },
      { postId: posts[1].id, assetId: a },
      { postId: posts[2].id, assetId: a },
      { postId: posts[2].id, assetId: b },
    ]);
    expect((await getAssetsByIds([b, "sai", a])).map((x) => [x.id, x.usedCount])).toEqual([[b, 0], [a, 2]]);
    expect(await names({ usage: "used" })).toEqual(["Hội thảo Đà Nẵng.png"]);
    expect((await listAssets({ usage: "unused" })).total).toBe(3);

    await sync(file("d", { name: "clip.mp4", mimeType: "video/mp4" }));
    expect((await listAssets({ missing: true })).total).toBe(3);
    expect((await listAssets({ missing: false })).items.map((x) => x.missing)).toEqual([false]);
    expect((await listAssets({})).folders).toEqual([]);
  });
});

describe("đường dẫn ảnh và tải file", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  const req = (headers: Record<string, string> = {}, q = "") => new Request(`http://x/api/media/1${q}`, { headers });

  it("cần đăng nhập, chỉ nhận id của app", async () => {
    await sync(file("co-anh"));
    const { id } = (await assets()).get("co-anh")!;
    mocks.source = sourceOf(async () => []);
    for (const route of [thumb, download]) {
      mocks.actor = null;
      const refused = await route(req(), ctx(id));
      expect(refused.status).toBe(401);
      expect(await refused.text()).toBe("");
      mocks.actor = ADMIN;
      expect((await route(req(), ctx(id))).status).toBe(200);
      for (const bad of ["co-anh", "../x", crypto.randomUUID()]) expect((await route(req(), ctx(bad))).status).toBe(404);
    }
  });

  it("ảnh: riêng tư, có ETag; file không có ảnh thì trả ảnh thay thế", async () => {
    await sync(file("co-anh"), file("khong-anh"));
    const rows = await assets();
    mocks.actor = ADMIN;
    mocks.source = sourceOf(async () => []);
    const ok = await thumb(req({}, "?size=large"), ctx(rows.get("co-anh")!.id));
    expect(ok.headers.get("cache-control")).toBe("private, no-cache, must-revalidate");
    const etag = ok.headers.get("etag")!;
    const called = vi.spyOn(mocks.source, "thumbnail");
    expect((await thumb(req({ "if-none-match": etag }, "?size=large"), ctx(rows.get("co-anh")!.id))).status).toBe(304);
    expect((await thumb(req({ "if-none-match": `"x", W/${etag}` }, "?size=large"), ctx(rows.get("co-anh")!.id))).status).toBe(304);
    expect(called).not.toHaveBeenCalled();
    mocks.actor = null;
    expect((await thumb(req({ "if-none-match": etag }, "?size=large"), ctx(rows.get("co-anh")!.id))).status).toBe(401);
    mocks.actor = ADMIN;
    const blank = await thumb(req(), ctx(rows.get("khong-anh")!.id));
    expect(blank.headers.get("content-type")).toBe("image/svg+xml");
    mocks.source = null;
    expect((await thumb(req(), ctx(rows.get("co-anh")!.id))).status).toBe(200);
    expect((await download(req(), ctx(rows.get("co-anh")!.id))).status).toBe(503);
  });

  it("tải: đính kèm, tên tiếng Việt, Range, không chạy SVG hay HTML", async () => {
    await sync(file("svg", { name: 'Ảnh "đẹp"\r\n.svg', mimeType: "image/svg+xml" }), file("doc", { mimeType: "application/vnd.google-apps.document", webViewLink: "https://docs.google.com/document/d/1" }));
    const rows = await assets();
    mocks.actor = ADMIN;
    mocks.source = sourceOf(async () => []);
    const full = await download(req({ range: "bytes=0-1,3-4" }), ctx(rows.get("svg")!.id));
    expect(full.status).toBe(200);
    expect(full.headers.get("content-disposition")).toBe(
      `attachment; filename="Anh _dep___.svg"; filename*=UTF-8''%E1%BA%A2nh%20%22%C4%91%E1%BA%B9p%22__.svg`,
    );
    expect(full.headers.get("x-content-type-options")).toBe("nosniff");
    expect(full.headers.get("content-security-policy")).toContain("sandbox");
    const part = await download(req({ range: "bytes=0-1" }), ctx(rows.get("svg")!.id));
    expect([part.status, part.headers.get("content-range"), await part.text()]).toEqual([206, "bytes 0-1/5", "he"]);
    const doc = await download(req(), ctx(rows.get("doc")!.id));
    expect([doc.status, doc.headers.get("location")]).toEqual([302, "https://docs.google.com/document/d/1"]);
  });
});

describe("tư liệu đã mất hoặc bị chặn tải", () => {
  const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
  it("file đã mất: không đọc Drive, không 304, không chuyển sang Google Docs", async () => {
    const doc = file("doc", { mimeType: "application/vnd.google-apps.document", webViewLink: "https://docs.google.com/document/d/1" });
    await sync(file("co-anh"), doc);
    mocks.actor = ADMIN;
    mocks.source = sourceOf(async () => []);
    const id = (await assets()).get("co-anh")!.id;
    const etag = (await thumb(new Request("http://x/"), ctx(id))).headers.get("etag")!;
    await sync();
    const calls = [vi.spyOn(mocks.source, "thumbnail"), vi.spyOn(mocks.source, "open")];
    const image = await thumb(new Request("http://x/", { headers: { "if-none-match": etag } }), ctx(id));
    expect([image.status, image.headers.get("content-type"), image.headers.get("etag")]).toEqual([200, "image/svg+xml", null]);
    for (const row of (await assets()).values()) expect((await download(new Request("http://x/"), ctx(row.id))).status).toBe(404);
    for (const call of calls) expect(call).not.toHaveBeenCalled();
  });

  it("chủ file tắt tải xuống: 403 kèm lời giải thích", async () => {
    await sync(file("a"));
    mocks.actor = ADMIN;
    mocks.source = { ...sourceOf(async () => []), open: async () => "restricted" };
    const refused = await download(new Request("http://x/"), ctx((await assets()).get("a")!.id));
    expect(refused.status).toBe(403);
    expect(await refused.text()).toContain("tắt quyền tải xuống");
  });
});

describe("cron", () => {
  const call = (authorization?: string) => cron(new Request("http://x", { method: "POST", headers: authorization ? { authorization } : {} }));
  it("chỉ chạy khi đúng CRON_SECRET, và từ chối khi chưa đặt", async () => {
    mocks.source = sourceOf(async () => [file("a")]);
    vi.stubEnv("CRON_SECRET", "");
    for (const h of [undefined, "Bearer ", "Bearer undefined"]) expect((await call(h)).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "bi-mat");
    for (const h of [undefined, "bi-mat", "Bearer sai", "Bearer bi-mat2"]) expect((await call(h)).status).toBe(401);
    expect(await lastSync()).toBeNull();
    const ok = await call("Bearer bi-mat");
    expect([ok.status, await ok.json()]).toEqual([200, { ok: true, data: { added: 1, updated: 0, missing: 0 } }]);
    mocks.source = null;
    expect((await call("Bearer bi-mat")).status).toBe(503);
  });
});
