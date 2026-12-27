// Hiển thị ngày giờ Việt Nam và liên kết tới bài. Thuần, dùng được ở server và client.

import { vi } from "@/content/vi";
import { addDays, fromVn, isHhmm, isYmd, isoWeekday, vnDate, vnTime } from "@/domain/week";

/** 2027-01-04 → 04/01 */
export const dayMonth = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
/** 2027-01-04 → 04/01/2027 */
export const fullDate = (ymd: string) => `${dayMonth(ymd)}/${ymd.slice(0, 4)}`;
/** dd/MM HH:mm */
export const shortDateTime = (d: Date) => `${dayMonth(vnDate(d))} ${vnTime(d)}`;
/** dd/MM/yyyy HH:mm */
export const fullDateTime = (d: Date) => `${fullDate(vnDate(d))} ${vnTime(d)}`;
/** dd/MM–dd/MM/yyyy của tuần bắt đầu từ thứ Hai `weekStart` */
export const weekLabel = (weekStart: string) => `${dayMonth(weekStart)}–${fullDate(addDays(weekStart, 6))}`;
export const weekdayName = (ymd: string) => vi.common.weekdays[isoWeekday(ymd) - 1];

/** Ngày giờ VN trong ô nhập → ISO; null khi thiếu hoặc sai. */
export function toIso(date: string, time: string): string | null {
  return isYmd(date) && isHhmm(time) ? fromVn(date, time).toISOString() : null;
}

/** Đường quay lại chỉ nhận đường dẫn trong app. */
export function safeFrom(from: unknown): string | null {
  return typeof from === "string" && /^\/(?![/\\])[^\s\\]*$/.test(from) ? from : null;
}

/** Liên kết tới bài; `from` (đường dẫn kèm bộ lọc) để nút Quay lại giữ nguyên tuần và bộ lọc. */
export function postHref(id: string, from?: string | null) {
  const back = safeFrom(from);
  return `/posts/${id}${back ? `?from=${encodeURIComponent(back)}` : ""}`;
}

export function buildQuery(path: string, params: Record<string, string | null | undefined>) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}
