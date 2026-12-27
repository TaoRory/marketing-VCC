import { z } from "zod";

// Đọc và kiểm tra biến môi trường khi CẦN, không phải lúc import: `next build` phải chạy được khi chưa có bí mật nào.
// Biến để trống trong .env được coi như không có.

const optional = z.string().trim().min(1).optional();

const schema = z.object({
  APP_URL: z.url({ protocol: /^https?$/ }).transform((u) => u.replace(/\/+$/, "")),
  BETTER_AUTH_SECRET: z.string().min(32),
  GOOGLE_CLIENT_ID: optional,
  GOOGLE_CLIENT_SECRET: optional,
  ADMIN_EMAILS: optional,
  GOOGLE_SERVICE_ACCOUNT_B64: optional,
  DRIVE_ROOT_FOLDER_ID: optional,
  CRON_SECRET: optional,
  DEV_LOGIN: optional,
  DRIVE_FAKE_DIR: optional,
});

type Env = z.output<typeof schema>;
type Key = keyof Env;

/** Lấy các biến được nêu tên; báo lỗi rõ tên biến (không in giá trị) nếu thiếu hoặc sai. */
export function env<K extends Key>(...keys: K[]): Pick<Env, K> {
  const mask = Object.fromEntries(keys.map((k) => [k, true])) as Record<Key, true>;
  const raw = Object.fromEntries(keys.map((k) => [k, process.env[k]?.trim() || undefined]));
  const parsed = schema.pick(mask).safeParse(raw);
  if (!parsed.success) {
    const names = [...new Set(parsed.error.issues.map((i) => String(i.path[0])))].join(", ");
    throw new Error(`Biến môi trường thiếu hoặc sai: ${names}. Xem .env.example và docs/SETUP.md.`);
  }
  return parsed.data as unknown as Pick<Env, K>;
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

export function isAdminEmail(email: string): boolean {
  const list = env("ADMIN_EMAILS").ADMIN_EMAILS ?? "";
  return list.split(",").map(normalizeEmail).filter(Boolean).includes(normalizeEmail(email));
}

export function isGoogleLoginConfigured(): boolean {
  const e = env("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET");
  return Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET);
}

/**
 * Đăng nhập không cần Google, chỉ để phát triển. `process.env.NODE_ENV` được Next thay bằng hằng số
 * lúc build, nên bản production luôn trả về false dù đặt DEV_LOGIN=1.
 */
export function isDevLoginEnabled(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return process.env.DEV_LOGIN === "1";
}
