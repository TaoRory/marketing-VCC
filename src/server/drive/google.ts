import { JWT } from "google-auth-library";
import { type DriveFile, type DriveSource, isIgnoredName, joinFolder } from "./source";

const API = "https://www.googleapis.com/drive/v3/files";
const FOLDER = "application/vnd.google-apps.folder";
const SHORTCUT = "application/vnd.google-apps.shortcut";
const MAX_ATTEMPTS = 5;
const PARALLEL_FOLDERS = 5;
const REQUEST_TIMEOUT_MS = 30_000;
const THUMB_WIDTH = { thumb: 400, large: 1600 } as const;

export type ServiceAccount = { client_email: string; private_key: string };

export function parseServiceAccount(b64: string): ServiceAccount | null {
  try {
    const json = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    if (typeof json?.client_email !== "string" || typeof json?.private_key !== "string") return null;
    return { client_email: json.client_email, private_key: json.private_key };
  } catch {
    return null;
  }
}

export class DriveError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "DriveError";
  }
}

type TokenClient = { getAccessToken(): Promise<{ token?: string | null }> };

type Options = {
  rootFolderId: string;
  credentials: ServiceAccount;
  /** Thay khi test. */
  createClient?: (c: ServiceAccount) => TokenClient;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
};

type ApiFile = {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  webViewLink?: string;
  createdTime?: string;
  modifiedTime?: string;
  capabilities?: { canListChildren?: boolean };
};

// Giữ JWT client giữa các request để dùng lại token còn hạn.
let cached: { key: string; client: TokenClient } | undefined;
const createJwt = (c: ServiceAccount): TokenClient =>
  new JWT({ email: c.client_email, key: c.private_key, scopes: ["https://www.googleapis.com/auth/drive.readonly"] });

/**
 * Xin token nhưng không chờ quá `signal`. Thư viện dùng chung một lượt xin đang treo cho mọi lời gọi,
 * nên khi hỏng thì bỏ hẳn client đó để lần thử sau gửi yêu cầu mới.
 */
async function accessToken(c: ServiceAccount, create: (c: ServiceAccount) => TokenClient, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const key = `${c.client_email}\n${c.private_key}`;
  if (cached?.key !== key) cached = { key, client: create(c) };
  const { client } = cached;
  const aborted = Promise.withResolvers<never>();
  const onAbort = () => aborted.reject(signal.reason);
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    const { token } = await Promise.race([client.getAccessToken(), aborted.promise]);
    if (!token) throw new DriveError("Không lấy được token của service account");
    return token;
  } catch (error) {
    if (cached?.client === client) cached = undefined;
    throw error;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

/** Chỉ gửi token tới máy chủ ảnh của Google. */
export function isGoogleImageUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname } = new URL(value);
  return protocol === "https:" && /(^|\.)(googleusercontent|google)\.com$/.test(hostname);
}

/**
 * Với thư mục "chỉ người được mời", Drive vẫn cho thấy tên thư mục nhưng trả danh sách con RỖNG chứ không báo lỗi.
 * Coi đó là lỗi, nếu không cả nhánh sẽ bị đánh dấu mất.
 */
function requireListable(folder: Pick<ApiFile, "capabilities">, path: string) {
  if (folder.capabilities?.canListChildren !== true) {
    throw new DriveError(`Service account không có quyền xem bên trong ${path ? `thư mục "${path}"` : "thư mục gốc"}`);
  }
}

export function googleDriveSource(o: Options): DriveSource {
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  /** fetch có token, thử lại khi 429, 5xx, hết hạn mức hoặc lỗi mạng. Timeout tính cả lúc xin token, tới khi nhận header. */
  async function request(url: string, init: { headers?: Record<string, string>; redirect?: RequestRedirect } = {}, signal?: AbortSignal) {
    for (let attempt = 1; ; attempt++) {
      signal?.throwIfAborted();
      const timer = new AbortController();
      const timeout = setTimeout(() => timer.abort(new DriveError("Google Drive không trả lời")), o.timeoutMs ?? REQUEST_TIMEOUT_MS);
      let failure: unknown;
      let retryAfter = 0;
      const attemptSignal = signal ? AbortSignal.any([signal, timer.signal]) : timer.signal;
      try {
        const token = await accessToken(o.credentials, o.createClient ?? createJwt, attemptSignal);
        const response = await fetch(url, {
          ...init,
          headers: { ...init.headers, Authorization: `Bearer ${token}` },
          signal: attemptSignal,
          cache: "no-store",
        });
        const limited =
          response.status === 403 && /rateLimitExceeded/i.test(await response.clone().text());
        if (response.status !== 429 && response.status < 500 && !limited) return response;
        retryAfter = Number(response.headers.get("retry-after")) || 0;
        await response.body?.cancel();
        failure = new DriveError(`Google Drive trả lỗi ${response.status}`, response.status);
      } catch (error) {
        failure = error;
      } finally {
        clearTimeout(timeout);
      }
      signal?.throwIfAborted();
      if (attempt >= MAX_ATTEMPTS) throw failure;
      await sleep(Math.min(Math.max(retryAfter * 1000, 500 * 2 ** (attempt - 1) + Math.random() * 250), 30_000));
    }
  }

  async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
    const response = await request(url, {}, signal);
    if (!response.ok) {
      await response.body?.cancel();
      throw new DriveError(`Google Drive trả lỗi ${response.status}`, response.status);
    }
    return (await response.json()) as T;
  }

  const fileUrl = (id: string, params: Record<string, string>) =>
    `${API}/${encodeURIComponent(id)}?${new URLSearchParams({ supportsAllDrives: "true", ...params })}`;

  async function listFolder(folderId: string, signal?: AbortSignal): Promise<ApiFile[]> {
    const files: ApiFile[] = [];
    let pageToken: string | undefined;
    do {
      const params = new URLSearchParams({
        q: `'${folderId.replace(/['\\]/g, "\\$&")}' in parents and trashed = false`,
        fields: "nextPageToken,incompleteSearch,files(id,name,mimeType,size,webViewLink,createdTime,modifiedTime,capabilities(canListChildren))",
        pageSize: "1000",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
        ...(pageToken && { pageToken }),
      });
      const page = await getJson<{ nextPageToken?: string; incompleteSearch?: boolean; files?: ApiFile[] }>(
        `${API}?${params}`,
        signal,
      );
      if (page.incompleteSearch || !page.files) throw new DriveError("Google Drive trả danh sách không đầy đủ");
      files.push(...page.files);
      pageToken = page.nextPageToken;
    } while (pageToken);
    return files;
  }

  return {
    async list(signal) {
      // Mất quyền xem thư mục gốc phải là lỗi, không được hiểu thành "thư mục trống".
      const root = await getJson<Pick<ApiFile, "mimeType" | "capabilities"> & { trashed?: boolean }>(
        fileUrl(o.rootFolderId, { fields: "id,mimeType,trashed,capabilities(canListChildren)" }),
        signal,
      );
      if (root.mimeType !== FOLDER || root.trashed) throw new DriveError("DRIVE_ROOT_FOLDER_ID không phải thư mục đang dùng");
      requireListable(root, "");

      const found = new Map<string, DriveFile>();
      const visited = new Set([o.rootFolderId]);
      let queue = [{ id: o.rootFolderId, path: "" }];
      while (queue.length) {
        const batch = queue.slice(0, PARALLEL_FOLDERS);
        queue = queue.slice(PARALLEL_FOLDERS);
        const listings = await Promise.all(batch.map((folder) => listFolder(folder.id, signal)));
        listings.forEach((files, i) => {
          for (const file of files) {
            if (isIgnoredName(file.name) || file.mimeType === SHORTCUT) continue;
            if (file.mimeType === FOLDER) {
              if (visited.has(file.id)) continue;
              visited.add(file.id);
              const path = joinFolder(batch[i].path, file.name);
              requireListable(file, path);
              queue.push({ id: file.id, path });
              continue;
            }
            found.set(file.id, {
              id: file.id,
              name: file.name,
              mimeType: file.mimeType,
              sizeBytes: file.size === undefined ? null : Number(file.size),
              folderPath: batch[i].path,
              webViewLink: file.webViewLink ?? null,
              createdAt: file.createdTime ? new Date(file.createdTime) : null,
              modifiedAt: file.modifiedTime ? new Date(file.modifiedTime) : null,
            });
          }
        });
      }
      return [...found.values()];
    },

    async thumbnail(fileId, size, signal) {
      let link: string | undefined;
      try {
        ({ thumbnailLink: link } = await getJson<{ thumbnailLink?: string }>(
          fileUrl(fileId, { fields: "thumbnailLink" }),
          signal,
        ));
      } catch (error) {
        if (error instanceof DriveError && error.status === 404) return null;
        throw error;
      }
      if (!link) return null;
      let url = link.replace(/=s\d+[^=/]*$/, `=s${THUMB_WIDTH[size]}`);
      // Tự theo chuyển hướng để kiểm tra máy chủ ở từng bước.
      for (let hop = 0; hop < 4; hop++) {
        if (!isGoogleImageUrl(url)) return null;
        const response = await request(url, { redirect: "manual" }, signal);
        const location = response.headers.get("location");
        if (response.status >= 300 && response.status < 400 && location) {
          await response.body?.cancel();
          url = new URL(location, url).href;
          continue;
        }
        const contentType = response.headers.get("content-type")?.split(";")[0].trim() ?? "";
        if (!response.ok || !response.body || !/^image\/(jpeg|png|webp|gif)$/.test(contentType)) {
          await response.body?.cancel();
          return null;
        }
        return { body: response.body, contentType };
      }
      return null;
    },

    async open(fileId, range, signal) {
      const response = await request(fileUrl(fileId, { alt: "media" }), { headers: range ? { Range: range } : {} }, signal);
      const { status } = response;
      if (status !== 200 && status !== 206) await response.body?.cancel();
      if (status === 404) return null;
      if (status === 403) {
        const file = await getJson<{ capabilities?: { canDownload?: boolean } }>(
          fileUrl(fileId, { fields: "capabilities(canDownload)" }),
          signal,
        );
        if (file.capabilities?.canDownload === false) return "restricted";
      }
      if (status !== 200 && status !== 206 && status !== 416) throw new DriveError(`Google Drive trả lỗi ${status}`, status);
      return {
        status,
        body: status === 416 ? null : response.body,
        // fetch đã giải nén nếu có, khi đó độ dài gốc không còn đúng.
        contentLength: status === 416 || response.headers.has("content-encoding") ? null : response.headers.get("content-length"),
        contentRange: response.headers.get("content-range"),
      };
    },
  };
}
