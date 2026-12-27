// Đọc thư mục Drive chia sẻ "Bất kỳ ai có đường liên kết", không cần service account.
// Dùng tạm khi chưa có GOOGLE_SERVICE_ACCOUNT_B64: trang danh sách này của Google không có tài liệu chính thức
// và không cho biết dung lượng hay giờ sửa chính xác. Mã tệp giống hệt API, nên chuyển sang service account không mất tư liệu đã gắn.
import { DriveError, isGoogleImageUrl } from "./google";
import { type DriveFile, type DriveSource, isIgnoredName, joinFolder } from "./source";

const FOLDER = "application/vnd.google-apps.folder";
const SHORTCUT = "application/vnd.google-apps.shortcut";
const PARALLEL_FOLDERS = 5;
const TIMEOUT_MS = 30_000;
const THUMB_WIDTH = { thumb: 400, large: 1600 } as const;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (html: string) =>
  html.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) =>
    name ? (ENTITIES[name] ?? all) : String.fromCodePoint(dec ? Number(dec) : parseInt(hex!, 16)));

type Entry = { id: string; name: string; mimeType: string; link: string };

/** Ném lỗi khi trang khác với dạng đã biết, để không hiểu nhầm thành "thư mục trống" rồi đánh dấu mất cả kho. */
export function parseFolderPage(html: string): Entry[] {
  const [, body] = html.split('<div class="flip-entries">');
  if (body === undefined) throw new DriveError("Không đọc được danh sách của thư mục Drive");
  return body.split('<div class="flip-entry" id="entry-').slice(1).map((part) => {
    const id = part.match(/^([\w-]+)"/)?.[1];
    const link = part.match(/<a href="(https:\/\/(?:drive|docs)\.google\.com\/[^"]+)"/)?.[1];
    const name = part.match(/<div class="flip-entry-title">([^<]*)<\/div>/)?.[1];
    if (!id || !link || !name) throw new DriveError("Danh sách của thư mục Drive có mục không đọc được");
    const mimeType = link.includes("/folders/")
      ? FOLDER
      : (part.match(/\/type\/([\w.+-]+\/[\w.+-]+)"/)?.[1] ?? "application/octet-stream");
    return { id, name: decode(name), mimeType, link: decode(link) };
  });
}

export function publicDriveSource(rootFolderId: string): DriveSource {
  /** Thời hạn chỉ tính tới khi nhận header, để không cắt ngang tệp lớn đang tải. */
  async function get(url: string, signal?: AbortSignal, init: RequestInit = {}) {
    const timer = new AbortController();
    const timeout = setTimeout(() => timer.abort(new DriveError("Google Drive không trả lời")), TIMEOUT_MS);
    try {
      return await fetch(url, { ...init, signal: signal ? AbortSignal.any([signal, timer.signal]) : timer.signal, cache: "no-store" });
    } finally {
      clearTimeout(timeout);
    }
  }

  async function listFolder(id: string, signal?: AbortSignal) {
    const response = await get(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(id)}`, signal);
    if (!response.ok) {
      await response.body?.cancel();
      throw new DriveError(`Google Drive trả lỗi ${response.status}. Thư mục phải được chia sẻ cho bất kỳ ai có đường liên kết`, response.status);
    }
    return parseFolderPage(await response.text());
  }

  return {
    async list(signal) {
      const found = new Map<string, DriveFile>();
      const visited = new Set([rootFolderId]);
      let queue = [{ id: rootFolderId, path: "" }];
      while (queue.length) {
        const batch = queue.slice(0, PARALLEL_FOLDERS);
        queue = queue.slice(PARALLEL_FOLDERS);
        const listings = await Promise.all(batch.map((folder) => listFolder(folder.id, signal)));
        listings.forEach((entries, i) => {
          for (const { id, name, mimeType, link } of entries) {
            if (isIgnoredName(name) || mimeType === SHORTCUT) continue;
            if (mimeType === FOLDER) {
              if (!visited.has(id)) queue.push({ id, path: joinFolder(batch[i].path, name) });
              visited.add(id);
              continue;
            }
            found.set(id, { id, name, mimeType, sizeBytes: null, folderPath: batch[i].path, webViewLink: link, createdAt: null, modifiedAt: null });
          }
        });
      }
      return [...found.values()];
    },

    async thumbnail(fileId, size, signal) {
      const response = await get(`https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w${THUMB_WIDTH[size]}`, signal);
      const contentType = response.headers.get("content-type")?.split(";")[0].trim() ?? "";
      if (!response.ok || !response.body || !isGoogleImageUrl(response.url) || !/^image\/(jpeg|png|webp|gif)$/.test(contentType)) {
        await response.body?.cancel();
        return null;
      }
      return { body: response.body, contentType };
    },

    async open(fileId, range, signal) {
      // confirm=t: bỏ qua trang hỏi lại của Google với tệp quá lớn để quét virus.
      const url = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(fileId)}&export=download&confirm=t`;
      const response = await get(url, signal, { headers: range ? { Range: range } : {} });
      const { status, headers } = response;
      const file = (status === 200 || status === 206) && headers.has("content-disposition");
      if (!file) await response.body?.cancel();
      if (status === 404) return null;
      // Google trả một trang web thay vì tệp khi hết lượt tải hoặc không cho tải.
      if (!file && status !== 416) throw new DriveError(`Google Drive không trả tệp (${status})`, status);
      return {
        status: status as 200 | 206 | 416,
        body: file ? response.body : null,
        contentLength: !file || headers.has("content-encoding") ? null : headers.get("content-length"),
        contentRange: headers.get("content-range"),
      };
    },
  };
}
