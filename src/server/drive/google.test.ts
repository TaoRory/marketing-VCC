import { afterEach, describe, expect, it, vi } from "vitest";
import { googleDriveSource, isGoogleImageUrl, parseServiceAccount } from "./google";

type Options = Parameters<typeof googleDriveSource>[0];

const FOLDER = "application/vnd.google-apps.folder";
const calls: { url: URL; init: RequestInit }[] = [];

function mockFetch(reply: (url: URL, init: RequestInit) => Response) {
  calls.length = 0;
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const url = new URL(input);
    calls.push({ url, init });
    return reply(url, init);
  });
}
afterEach(() => vi.unstubAllGlobals());

const sleeps: number[] = [];
let account = 0; // mỗi nguồn một tài khoản, để không dùng lại token client của test trước
const source = (over: Partial<Options> = {}) => {
  sleeps.length = 0;
  return googleDriveSource({
    rootFolderId: "root",
    credentials: { client_email: `a${account++}`, private_key: "b" },
    createClient: () => ({ getAccessToken: async () => ({ token: "tok" }) }),
    sleep: async (ms) => void sleeps.push(ms),
    ...over,
  });
};
const isRoot = (url: URL) => url.pathname.endsWith("/files/root");
const capabilities = { canListChildren: true };
const rootOk = () => Response.json({ id: "root", mimeType: FOLDER, capabilities });
const parentOf = (url: URL) => url.searchParams.get("q")!.match(/^'(.+?)' in parents/)![1];

describe("nguồn Google Drive", () => {
  it("đọc nhiều trang và thư mục con, bỏ lối tắt và tên bắt đầu bằng _ hoặc .", async () => {
    mockFetch((url) => {
      if (isRoot(url)) return rootOk();
      const parent = parentOf(url);
      const page = url.searchParams.get("pageToken");
      if (parent === "root" && !page)
        return Response.json({
          nextPageToken: "p2",
          files: [
            { id: "y", name: "2027", mimeType: FOLDER, capabilities },
            { id: "x", name: "_nháp", mimeType: FOLDER },
            { id: "s", name: "Lối tắt", mimeType: "application/vnd.google-apps.shortcut" },
          ],
        });
      if (parent === "root") return Response.json({ files: [{ id: "f1", name: "a.png", mimeType: "image/png", size: "12", modifiedTime: "2027-01-02T03:04:05Z" }, { id: "h", name: ".ẩn", mimeType: "text/plain" }] });
      if (parent === "y") return Response.json({ files: [{ id: "m", name: "Tháng 1/2", mimeType: FOLDER, capabilities }] });
      if (parent === "m") return Response.json({ files: [{ id: "f2", name: "b.mp4", mimeType: "video/mp4" }] });
      throw new Error(`Không được đọc ${parent}`);
    });
    const files = await source().list();
    expect(files.map((f) => [f.id, f.folderPath, f.sizeBytes])).toEqual([["f1", "", 12], ["f2", "2027/Tháng 1-2", null]]);
    expect(files[0].modifiedAt).toEqual(new Date("2027-01-02T03:04:05Z"));
    for (const { url, init } of calls.slice(1)) {
      expect(url.searchParams.get("supportsAllDrives")).toBe("true");
      expect(url.searchParams.get("includeItemsFromAllDrives")).toBe("true");
      expect(new Headers(init.headers).get("authorization")).toBe("Bearer tok");
    }
  });

  it("thử lại khi 429, 5xx, hết hạn mức; tôn trọng Retry-After", async () => {
    const replies = [
      new Response("", { status: 429, headers: { "retry-after": "7" } }),
      new Response("", { status: 503 }),
      Response.json({ error: { errors: [{ reason: "userRateLimitExceeded" }] } }, { status: 403 }),
      rootOk(),
      Response.json({ files: [] }),
    ];
    mockFetch(() => replies.shift()!);
    expect(await source().list()).toEqual([]);
    expect(sleeps).toHaveLength(3);
    expect(sleeps[0]).toBe(7000);
  });

  it("dừng sau 5 lần, và không thử lại khi mất quyền", async () => {
    mockFetch(() => new Response("", { status: 500 }));
    await expect(source().list()).rejects.toThrow("500");
    expect(calls).toHaveLength(5);
    mockFetch(() => new Response("", { status: 404 }));
    await expect(source().list()).rejects.toThrow("404");
    expect(calls).toHaveLength(1);
  });

  it("lỗi ở thư mục con hoặc danh sách không đầy đủ thì hỏng cả lượt", async () => {
    mockFetch((url) => {
      if (isRoot(url)) return rootOk();
      return parentOf(url) === "root" ? Response.json({ files: [{ id: "sub", name: "A", mimeType: FOLDER, capabilities }] }) : new Response("", { status: 403 });
    });
    await expect(source().list()).rejects.toThrow("403");
    mockFetch((url) => (isRoot(url) ? rootOk() : Response.json({ incompleteSearch: true, files: [] })));
    await expect(source().list()).rejects.toThrow("không đầy đủ");
    mockFetch(() => Response.json({ id: "root", mimeType: FOLDER, trashed: true }));
    await expect(source().list()).rejects.toThrow("DRIVE_ROOT_FOLDER_ID");
  });

  it("không xem được bên trong thư mục gốc hoặc thư mục con thì báo lỗi, không hiểu thành thư mục trống", async () => {
    const closed = { canListChildren: false };
    mockFetch((url) => (isRoot(url) ? Response.json({ id: "root", mimeType: FOLDER, capabilities: closed }) : Response.json({ files: [] })));
    await expect(source().list()).rejects.toThrow("thư mục gốc");
    expect(calls).toHaveLength(1);
    expect(calls[0].url.searchParams.get("fields")).toContain("canListChildren");
    mockFetch((url) => {
      if (isRoot(url)) return rootOk();
      return Response.json({ files: parentOf(url) === "root" ? [{ id: "kin", name: "Kín", mimeType: FOLDER, capabilities: closed }] : [] });
    });
    await expect(source().list()).rejects.toThrow('thư mục "Kín"');
    expect(calls[1].url.searchParams.get("fields")).toContain("canListChildren");
  });

  it("xin token bị treo: hết giờ thì thử lại bằng yêu cầu mới, huỷ thì thoát ngay", async () => {
    mockFetch((url) => (isRoot(url) ? rootOk() : Response.json({ files: [] })));
    const stuck = { getAccessToken: () => new Promise<never>(() => {}) };
    const createClient = vi.fn<NonNullable<Options["createClient"]>>().mockReturnValueOnce(stuck).mockReturnValue({ getAccessToken: async () => ({ token: "moi" }) });
    expect(await source({ createClient, timeoutMs: 20 }).list()).toEqual([]);
    expect(createClient).toHaveBeenCalledTimes(2);
    expect(new Headers(calls[0].init.headers).get("authorization")).toBe("Bearer moi");

    const abort = new AbortController();
    const pending = source({ createClient: () => stuck }).list(abort.signal);
    setTimeout(() => abort.abort(new Error("hết giờ cả lượt")), 20);
    await expect(pending).rejects.toThrow("hết giờ cả lượt");
    expect(sleeps).toEqual([]);
  });

  it("phân biệt chủ file tắt tải xuống với lỗi 403 khác", async () => {
    const reply = (canDownload: boolean) => (url: URL) =>
      url.searchParams.has("alt") ? Response.json({ error: { errors: [{ reason: "cannotDownloadFile" }] } }, { status: 403 }) : Response.json({ capabilities: { canDownload } });
    mockFetch(reply(false));
    expect(await source().open("f", null)).toBe("restricted");
    mockFetch(reply(true));
    await expect(source().open("f", null)).rejects.toThrow("403");
  });

  it("chỉ gửi token tới máy chủ ảnh của Google, kể cả sau chuyển hướng", async () => {
    expect(isGoogleImageUrl("https://lh3.googleusercontent.com/x=s220")).toBe(true);
    for (const bad of ["http://lh3.googleusercontent.com/x", "https://evilgoogle.com/x", "https://google.com.evil.vn/x", "https://google.com@evil.vn/", "x"])
      expect(isGoogleImageUrl(bad)).toBe(false);

    const png = () => new Response("img", { headers: { "content-type": "image/png" } });
    mockFetch((url) => (url.hostname === "www.googleapis.com" ? Response.json({ thumbnailLink: "https://lh3.googleusercontent.com/x=s220" }) : png()));
    expect((await source().thumbnail("f", "large"))?.contentType).toBe("image/png");
    expect(calls[1].url.href).toBe("https://lh3.googleusercontent.com/x=s1600");

    mockFetch((url) => (url.hostname === "www.googleapis.com" ? Response.json({ thumbnailLink: "https://evil.vn/x" }) : png()));
    expect(await source().thumbnail("f", "thumb")).toBeNull();
    expect(calls).toHaveLength(1);

    mockFetch((url) =>
      url.hostname === "www.googleapis.com"
        ? Response.json({ thumbnailLink: "https://lh3.googleusercontent.com/x=s220" })
        : new Response(null, { status: 302, headers: { location: "https://evil.vn/x" } }),
    );
    expect(await source().thumbnail("f", "thumb")).toBeNull();
    expect(calls).toHaveLength(2);
  });

  it("không trả SVG làm ảnh xem trước; file không có ảnh thì null", async () => {
    mockFetch((url) =>
      url.hostname === "www.googleapis.com"
        ? Response.json({ thumbnailLink: "https://lh3.googleusercontent.com/x" })
        : new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } }),
    );
    expect(await source().thumbnail("f", "thumb")).toBeNull();
    mockFetch(() => Response.json({}));
    expect(await source().thumbnail("f", "thumb")).toBeNull();
  });

  it("chuyển tiếp Range, 416 và 404", async () => {
    mockFetch(() => new Response("bc", { status: 206, headers: { "content-range": "bytes 1-2/5", "content-length": "2" } }));
    const part = await source().open("f", "bytes=1-2");
    expect(new Headers(calls[0].init.headers).get("range")).toBe("bytes=1-2");
    expect(calls[0].url.searchParams.get("alt")).toBe("media");
    expect(part).toMatchObject({ status: 206, contentRange: "bytes 1-2/5", contentLength: "2" });
    mockFetch(() => new Response("", { status: 416, headers: { "content-range": "bytes */5" } }));
    expect(await source().open("f", "bytes=9-")).toMatchObject({ status: 416, body: null, contentRange: "bytes */5" });
    mockFetch(() => new Response("", { status: 404 }));
    expect(await source().open("f", null)).toBeNull();
  });

  it("đọc JSON service account, sai thì null", () => {
    const b64 = (s: string) => Buffer.from(s).toString("base64");
    expect(parseServiceAccount(b64('{"client_email":"a@b","private_key":"k","type":"service_account"}'))).toEqual({ client_email: "a@b", private_key: "k" });
    expect(parseServiceAccount(b64("{}"))).toBeNull();
    expect(parseServiceAccount("không phải base64")).toBeNull();
  });
});
