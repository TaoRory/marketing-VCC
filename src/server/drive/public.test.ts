import { afterEach, describe, expect, it, vi } from "vitest";
import { parseFolderPage, publicDriveSource } from "./public";

const folder = (id: string, name: string) =>
  `<div class="flip-entry" id="entry-${id}" tabindex="0" role="link"><div class="flip-entry-info"><a href="https://drive.google.com/drive/folders/${id}" target="_blank"><div class="flip-entry-title">${name}</div></a></div></div>`;
const file = (id: string, name: string, mime: string) =>
  `<div class="flip-entry" id="entry-${id}" tabindex="0" role="link"><div class="flip-entry-info"><a href="https://drive.google.com/file/d/${id}/view?usp=drive_web" target="_blank"><div class="flip-entry-list-icon"><img src="https://drive-thirdparty.googleusercontent.com/16/type/${mime}" alt=""/></div><div class="flip-entry-title">${name}</div></a></div></div>`;
const page = (...entries: string[]) => `<html><body><div class="flip-entries">${entries.join("")}</div></body></html>`;

const calls: { url: URL; init: RequestInit }[] = [];
function mockFetch(reply: (url: URL) => Response) {
  calls.length = 0;
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    calls.push({ url: new URL(input), init });
    return reply(new URL(input));
  });
}
afterEach(() => vi.unstubAllGlobals());

describe("thư mục Drive mở bằng link chia sẻ", () => {
  it("đọc cả thư mục con, giải mã tên, bỏ tên bắt đầu bằng _", async () => {
    const pages: Record<string, string> = {
      root: page(folder("w1", "Tuần 28/12"), folder("x", "_nháp"), file("a", "A &amp; &quot;B&quot; &#39;C&#39;.png", "image/png")),
      w1: page(file("b", "b.mp4", "video/mp4"), folder("root", "vòng lặp")),
    };
    mockFetch((url) => new Response(pages[url.searchParams.get("id")!]));
    const files = await publicDriveSource("root").list();
    expect(files.map((f) => [f.id, f.name, f.mimeType, f.folderPath])).toEqual([
      ["a", `A & "B" 'C'.png`, "image/png", ""],
      ["b", "b.mp4", "video/mp4", "Tuần 28-12"],
    ]);
    expect(calls).toHaveLength(2);
  });

  it("thư mục trống là hợp lệ, trang lạ hoặc thư mục đóng là lỗi", async () => {
    expect(parseFolderPage(page())).toEqual([]);
    expect(() => parseFolderPage("<html>Đăng nhập</html>")).toThrow("Không đọc được");
    expect(() => parseFolderPage(page(`<div class="flip-entry" id="entry-z"><b>khác</b></div>`))).toThrow("không đọc được");
    mockFetch(() => new Response("", { status: 404 }));
    await expect(publicDriveSource("root").list()).rejects.toThrow("404");
  });

  it("tải tệp theo đoạn, báo lỗi khi Google trả trang web thay vì tệp", async () => {
    const source = publicDriveSource("root");
    mockFetch(() => new Response("ab", { status: 206, headers: { "content-disposition": "attachment", "content-range": "bytes 0-1/9", "content-length": "2" } }));
    expect(await source.open("f", "bytes=0-1")).toMatchObject({ status: 206, contentRange: "bytes 0-1/9", contentLength: "2" });
    expect(new Headers(calls[0].init.headers).get("range")).toBe("bytes=0-1");
    mockFetch(() => new Response("<html>", { headers: { "content-type": "text/html" } }));
    await expect(source.open("f", null)).rejects.toThrow("không trả tệp");
    mockFetch(() => new Response("", { status: 404 }));
    expect(await source.open("f", null)).toBeNull();
  });
});
