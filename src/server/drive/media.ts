import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { isUuid } from "@/server/library";
import { getActor } from "@/server/session";
import { type ThumbSize, getDriveSource } from "./source";

const NO_STORE = { "Cache-Control": "private, no-store" };
// Phòng khi trình duyệt mở thẳng đường dẫn: không cho nội dung chạy script.
const SAFE = { "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox" };

// Trình duyệt mở thẳng đường dẫn tải, nên người dùng đọc được câu này.
const DOWNLOAD_RESTRICTED = "Chủ sở hữu tệp này đã tắt quyền tải xuống. Bạn nhờ họ bật lại trong phần chia sẻ trên Google Drive.";

const deny = (status: 401 | 404 | 502 | 503) => new Response(null, { status, headers: { ...NO_STORE, ...SAFE } });

/** Khách chỉ gửi id của app; id trên Drive luôn lấy từ DB. */
async function authorizedAsset(id: string) {
  if (!(await getActor())) return deny(401);
  if (!isUuid(id)) return deny(404);
  const [asset] = await db.select().from(schema.mediaAsset).where(eq(schema.mediaAsset.id, id));
  return asset ?? deny(404);
}

const PLACEHOLDER = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" role="img" aria-hidden="true"><rect width="400" height="300" fill="#e7e5e4"/><path d="M165 95h50l25 25v85h-75z" fill="none" stroke="#a8a29e" stroke-width="6" stroke-linejoin="round"/><path d="M213 95v27h27" fill="none" stroke="#a8a29e" stroke-width="6" stroke-linejoin="round"/></svg>`;
const placeholder = (cache: string) =>
  new Response(PLACEHOLDER, { headers: { ...SAFE, "Content-Type": "image/svg+xml", "Cache-Control": cache } });

export async function thumbnailResponse(request: Request, id: string): Promise<Response> {
  const asset = await authorizedAsset(id);
  if (asset instanceof Response) return asset;
  // File đã rời thư mục Drive (có thể vì chuyển vào chỗ kín): không đọc lại nữa, kể cả bằng ETag cũ.
  if (asset.missingAt) return placeholder(NO_STORE["Cache-Control"]);
  const size: ThumbSize = new URL(request.url).searchParams.get("size") === "large" ? "large" : "thumb";

  const etag = `"${asset.id}-${asset.driveModifiedAt?.getTime() ?? 0}-${size}"`;
  // Trình duyệt được giữ ảnh nhưng lần nào cũng phải hỏi lại, để người đã đăng xuất hoặc bị khoá không xem tiếp được.
  const cacheHeaders = { "Cache-Control": "private, no-cache, must-revalidate", ETag: etag };
  const known = request.headers.get("if-none-match")?.split(",").map((tag) => tag.trim().replace(/^W\//, ""));
  // Không biết giờ sửa (thư mục đọc qua link chia sẻ) thì không chắc ảnh cũ còn đúng: lấy lại.
  if (asset.driveModifiedAt && known?.includes(etag)) return new Response(null, { status: 304, headers: cacheHeaders });

  try {
    const source = await getDriveSource();
    const image = await source?.thumbnail(asset.driveFileId, size, request.signal);
    // File mới tải lên có thể chưa có ảnh xem trước, nên chỉ nhớ ảnh thay thế trong ít phút.
    if (!image) return placeholder("private, max-age=300");
    return new Response(image.body, { headers: { ...SAFE, ...cacheHeaders, "Content-Type": image.contentType } });
  } catch (error) {
    console.error("Không lấy được ảnh xem trước:", asset.id, error);
    return placeholder(NO_STORE["Cache-Control"]);
  }
}

export function attachmentHeader(name: string): string {
  const clean = name.toWellFormed().replace(/[\u0000-\u001f\u007f/\\]/g, "_") || "file";
  const ascii = clean
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/Đ/g, "D")
    .replace(/đ/g, "d")
    .replace(/[^\x20-\x7e]|["%]/g, "_");
  const utf8 = encodeURIComponent(clean.normalize("NFC")).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

export async function downloadResponse(request: Request, id: string): Promise<Response> {
  const asset = await authorizedAsset(id);
  if (asset instanceof Response) return asset;
  if (asset.missingAt) return deny(404);

  // Google Docs, Sheets, Slides không có file gốc để tải: mở trên Drive.
  if (asset.mimeType.startsWith("application/vnd.google-apps.")) {
    const link = asset.webViewLink;
    if (!link || !/^https:\/\/(docs|drive)\.google\.com\//.test(link)) return deny(404);
    return new Response(null, { status: 302, headers: { ...NO_STORE, Location: link } });
  }

  const source = await getDriveSource();
  if (!source) return deny(503);
  const header = request.headers.get("range");
  // Dạng lạ hoặc nhiều đoạn: bỏ qua Range và gửi cả file, đúng theo chuẩn HTTP.
  const range = header && /^bytes=(\d+-\d*|-\d+)$/.test(header) ? header : null;
  try {
    const content = await source.open(asset.driveFileId, range, request.signal);
    if (!content) return deny(404);
    if (content === "restricted") {
      return new Response(DOWNLOAD_RESTRICTED, {
        status: 403,
        headers: { ...NO_STORE, ...SAFE, "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    const headers = new Headers({
      ...SAFE,
      ...NO_STORE,
      "Content-Type": /^[\w.+-]+\/[\w.+-]+$/.test(asset.mimeType) ? asset.mimeType : "application/octet-stream",
      "Content-Disposition": attachmentHeader(asset.name),
      "Accept-Ranges": "bytes",
    });
    if (content.contentLength) headers.set("Content-Length", content.contentLength);
    if (content.contentRange) headers.set("Content-Range", content.contentRange);
    return new Response(content.body, { status: content.status, headers });
  } catch (error) {
    console.error("Không tải được file từ Drive:", asset.id, error);
    return deny(502);
  }
}
