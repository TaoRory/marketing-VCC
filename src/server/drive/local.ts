// Nguồn thay thế Drive khi phát triển: đọc một thư mục trên máy. Không có trong bản production.
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { type DriveFile, type DriveSource, isIgnoredName, joinFolder } from "./source";

const MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".mp4": "video/mp4",
  ".mov": "video/quicktime",
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".html": "text/html",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
const PREVIEWABLE = /^image\/(jpeg|png|webp|gif)$/;
const mimeOf = (name: string) => MIME[path.extname(name).toLowerCase()] ?? "application/octet-stream";

const toWeb = (file: string, range?: { start: number; end: number }) =>
  Readable.toWeb(createReadStream(/*turbopackIgnore: true*/ file, range)) as ReadableStream<Uint8Array>;

export function localDriveSource(dir: string): DriveSource {
  const root = path.resolve(/*turbopackIgnore: true*/ process.cwd(), dir);

  const idOf = (file: string) =>
    `local-${Buffer.from(path.relative(root, file).split(path.sep).join("/")).toString("base64url")}`;

  /** Id lấy từ DB, nhưng vẫn không cho đi ra ngoài thư mục gốc. */
  async function locate(id: string) {
    if (!id.startsWith("local-")) return null;
    const file = path.resolve(root, Buffer.from(id.slice(6), "base64url").toString("utf8"));
    if (!file.startsWith(root + path.sep)) return null;
    const info = await stat(/*turbopackIgnore: true*/ file).catch(() => null);
    return info?.isFile() ? { file, size: info.size } : null;
  }

  return {
    async list(signal) {
      const files: DriveFile[] = [];
      const walk = async (folder: string, folderPath: string): Promise<void> => {
        signal?.throwIfAborted();
        for (const entry of await readdir(/*turbopackIgnore: true*/ folder, { withFileTypes: true })) {
          if (isIgnoredName(entry.name)) continue;
          const full = path.join(folder, entry.name);
          if (entry.isDirectory()) await walk(full, joinFolder(folderPath, entry.name));
          else if (entry.isFile()) {
            const info = await stat(/*turbopackIgnore: true*/ full);
            files.push({
              id: idOf(full),
              name: entry.name,
              mimeType: mimeOf(entry.name),
              sizeBytes: info.size,
              folderPath,
              webViewLink: null,
              createdAt: info.birthtime,
              modifiedAt: info.mtime,
            });
          }
        }
      };
      await walk(root, "");
      return files;
    },

    async thumbnail(id) {
      const found = await locate(id);
      if (!found) return null;
      const contentType = mimeOf(found.file);
      return PREVIEWABLE.test(contentType) ? { body: toWeb(found.file), contentType } : null;
    },

    async open(id, range) {
      const found = await locate(id);
      if (!found) return null;
      const { file, size } = found;
      const match = range?.match(/^bytes=(\d*)-(\d*)$/);
      if (!match) return { status: 200, body: toWeb(file), contentLength: String(size), contentRange: null };
      const start = match[1] ? Number(match[1]) : Math.max(size - Number(match[2]), 0);
      const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
      if (start > end) return { status: 416, body: null, contentLength: null, contentRange: `bytes */${size}` };
      return {
        status: 206,
        body: toWeb(file, { start, end }),
        contentLength: String(end - start + 1),
        contentRange: `bytes ${start}-${end}/${size}`,
      };
    },
  };
}
