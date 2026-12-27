// Ngày giờ theo giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7, không đổi giờ mùa hè).
// Mọi phép tính dùng số học UTC + 7 giờ cố định, không phụ thuộc múi giờ của máy chủ.

const OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

function ymdParts(ymd: string): [number, number, number] {
  const m = YMD_RE.exec(ymd);
  if (!m) throw new RangeError(`Invalid date: ${ymd}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) {
    throw new RangeError(`Invalid date: ${ymd}`);
  }
  return [y, mo, d];
}

function utcYmd(t: Date): string {
  return `${pad(t.getUTCFullYear(), 4)}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Khoảng năm (giờ VN) mà app chấp nhận cho lịch đăng, giờ đăng, tham số tuần và file kế hoạch. */
export const MIN_YEAR = 2020;
export const MAX_YEAR = 2100;

/** Chuỗi yyyy-MM-dd là một ngày có thật, năm trong khoảng MIN_YEAR..MAX_YEAR. */
export function isYmd(s: unknown): s is string {
  if (typeof s !== "string") return false;
  try {
    const [y] = ymdParts(s);
    return y >= MIN_YEAR && y <= MAX_YEAR;
  } catch {
    return false;
  }
}

/** Thời điểm hợp lệ, năm theo giờ VN trong khoảng MIN_YEAR..MAX_YEAR. */
export function isSupportedInstant(d: Date): boolean {
  if (Number.isNaN(d.getTime())) return false;
  const y = new Date(d.getTime() + OFFSET_MS).getUTCFullYear();
  return y >= MIN_YEAR && y <= MAX_YEAR;
}

/** Chuỗi HH:mm (00:00 đến 23:59). */
export function isHhmm(s: unknown): s is string {
  return typeof s === "string" && HHMM_RE.test(s);
}

/** Ngày (yyyy-MM-dd) theo giờ VN của một thời điểm. */
export function vnDate(d: Date): string {
  return utcYmd(new Date(d.getTime() + OFFSET_MS));
}

/** Giờ phút (HH:mm) theo giờ VN của một thời điểm. */
export function vnTime(d: Date): string {
  const t = new Date(d.getTime() + OFFSET_MS);
  return `${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

/** Thời điểm ứng với ngày giờ VN. */
export function fromVn(ymd: string, hhmm = "00:00"): Date {
  const [y, mo, d] = ymdParts(ymd);
  const m = HHMM_RE.exec(hhmm);
  if (!m) throw new RangeError(`Invalid time: ${hhmm}`);
  return new Date(Date.UTC(y, mo - 1, d, Number(m[1]), Number(m[2])) - OFFSET_MS);
}

export function addDays(ymd: string, n: number): string {
  const [y, mo, d] = ymdParts(ymd);
  return utcYmd(new Date(Date.UTC(y, mo - 1, d) + n * DAY_MS));
}

/** 1 = thứ Hai ... 7 = Chủ nhật. */
export function isoWeekday(ymd: string): number {
  const [y, mo, d] = ymdParts(ymd);
  const w = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}

/** Thứ Hai (giờ VN) của tuần chứa thời điểm d. */
export function weekStartOf(d: Date): string {
  const day = vnDate(d);
  return addDays(day, 1 - isoWeekday(day));
}

/** Thứ Hai của tuần chứa ngày ymd. */
export function weekStartOfYmd(ymd: string): string {
  return addDays(ymd, 1 - isoWeekday(ymd));
}

export function isWeekStart(ymd: string): boolean {
  return isYmd(ymd) && isoWeekday(ymd) === 1;
}

/** Khoảng thời gian của tuần chứa ngày ymd (thường là thứ Hai): from = 00:00 thứ Hai giờ VN, to (loại trừ) = 00:00 thứ Hai tuần sau. */
export function weekRange(ymd: string): { from: Date; to: Date } {
  const start = weekStartOfYmd(ymd);
  return { from: fromVn(start), to: fromVn(addDays(start, 7)) };
}

/** Tháng dương lịch (giờ VN) chứa ngày ymd; to loại trừ. */
export function monthRange(ymd: string): { from: Date; to: Date } {
  const [y, mo] = ymdParts(ymd);
  const next = mo === 12 ? `${pad(y + 1, 4)}-01-01` : `${pad(y, 4)}-${pad(mo + 1)}-01`;
  return { from: fromVn(`${pad(y, 4)}-${pad(mo)}-01`), to: fromVn(next) };
}

/** Quý dương lịch (giờ VN) chứa ngày ymd; to loại trừ. */
export function quarterRange(ymd: string): { from: Date; to: Date } {
  const [y, mo] = ymdParts(ymd);
  const q0 = Math.floor((mo - 1) / 3) * 3 + 1; // 1, 4, 7, 10
  const next = q0 === 10 ? `${pad(y + 1, 4)}-01-01` : `${pad(y, 4)}-${pad(q0 + 3)}-01`;
  return { from: fromVn(`${pad(y, 4)}-${pad(q0)}-01`), to: fromVn(next) };
}

/** Hết ngày hẹn theo giờ VN (00:00 ngày hôm sau), mốc để tính đúng hạn. */
export function endOfVnDay(d: Date): Date {
  // Số học thuần (không qua chuỗi ngày) để dữ liệu cũ ngoài khoảng năm hỗ trợ cũng không làm hỏng trang.
  const local = d.getTime() + OFFSET_MS;
  return new Date(Math.floor(local / DAY_MS) * DAY_MS + DAY_MS - OFFSET_MS);
}

/**
 * Chuẩn hoá tham số ?week= từ URL: ngày hợp lệ bất kỳ đưa về thứ Hai của tuần đó;
 * thiếu hoặc sai định dạng thì lấy tuần hiện tại.
 */
export function normalizeWeek(s: string | null | undefined, now: Date = new Date()): string {
  return isYmd(s) ? weekStartOfYmd(s) : weekStartOf(now);
}
