import type { AssetKind } from "@/domain/types";
import { env } from "@/lib/env";
import { googleDriveSource, parseServiceAccount } from "./google";
import { publicDriveSource } from "./public";

export type DriveFile = {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number | null;
  /** "2027/Tháng 1"; rỗng = thư mục gốc. */
  folderPath: string;
  webViewLink: string | null;
  createdAt: Date | null;
  modifiedAt: Date | null;
};

export type ThumbSize = "thumb" | "large";

export type DriveContent = {
  /** 200 toàn bộ, 206 một đoạn, 416 đoạn không hợp lệ. */
  status: 200 | 206 | 416;
  body: ReadableStream<Uint8Array> | null;
  contentLength: string | null;
  contentRange: string | null;
};

/** Nguồn tư liệu, chỉ đọc. */
export interface DriveSource {
  /** Trả về ĐẦY ĐỦ danh sách hoặc ném lỗi; không bao giờ trả về một phần. */
  list(signal?: AbortSignal): Promise<DriveFile[]>;
  /** null = file không có ảnh xem trước. */
  thumbnail(fileId: string, size: ThumbSize, signal?: AbortSignal): Promise<{ body: ReadableStream<Uint8Array>; contentType: string } | null>;
  /**
   * null = file không còn trên Drive; "restricted" = chủ file đã tắt quyền tải xuống.
   * `range` đã được kiểm tra dạng "bytes=...".
   */
  open(fileId: string, range: string | null, signal?: AbortSignal): Promise<DriveContent | "restricted" | null>;
}

/** Tên bắt đầu bằng "_" hoặc "." là file nháp, file ẩn: không đưa vào kho. */
export const isIgnoredName = (name: string) => /^[_.]/.test(name);

/** Dấu "/" trong tên thư mục Drive sẽ làm hỏng đường dẫn, nên thay bằng "-". */
export const joinFolder = (parent: string, name: string) =>
  (parent ? `${parent}/` : "") + name.trim().replaceAll("/", "-");

export function assetKind(mimeType: string): AssetKind {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("video/")) return "video";
  if (
    mimeType.startsWith("text/") ||
    /^application\/(pdf|rtf|msword|vnd\.ms-(excel|powerpoint)|vnd\.openxmlformats-officedocument\..+|vnd\.oasis\.opendocument\..+|vnd\.google-apps\.(document|spreadsheet|presentation))$/.test(mimeType)
  )
    return "document";
  return "other";
}

/** null = chưa cấu hình Drive. Có mã thư mục mà chưa có service account: đọc thư mục qua link chia sẻ công khai. */
export async function getDriveSource(): Promise<DriveSource | null> {
  const e = env("GOOGLE_SERVICE_ACCOUNT_B64", "DRIVE_ROOT_FOLDER_ID", "DRIVE_FAKE_DIR");
  // Nhánh này bị loại khỏi bản production vì NODE_ENV được thay bằng hằng số lúc build.
  if (process.env.NODE_ENV !== "production" && e.DRIVE_FAKE_DIR) {
    const { localDriveSource } = await import("./local");
    return localDriveSource(e.DRIVE_FAKE_DIR);
  }
  if (!e.DRIVE_ROOT_FOLDER_ID) return null;
  if (!e.GOOGLE_SERVICE_ACCOUNT_B64) return publicDriveSource(e.DRIVE_ROOT_FOLDER_ID);
  const credentials = parseServiceAccount(e.GOOGLE_SERVICE_ACCOUNT_B64);
  if (!credentials) {
    console.error("GOOGLE_SERVICE_ACCOUNT_B64 không phải JSON service account mã hoá base64.");
    return null;
  }
  return googleDriveSource({ rootFolderId: e.DRIVE_ROOT_FOLDER_ID, credentials });
}
