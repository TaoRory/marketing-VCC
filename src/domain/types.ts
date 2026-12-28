// Hợp đồng dữ liệu chung cho domain, server và giao diện. Không import gì từ server.

export const ROLES = ["admin", "editor"] as const;
export type Role = (typeof ROLES)[number];

export const POST_STATUSES = [
  "planned",
  "in_progress",
  "in_review",
  "changes_requested",
  "approved",
  "published",
  "cancelled",
] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

/** Trạng thái theo thời gian, luôn tính ra chứ không lưu. */
export const DUE_STATES = [
  "upcoming", // chưa tới giờ
  "due", // đã tới giờ, vẫn trong ngày hẹn, chưa đăng
  "overdue", // đã qua ngày hẹn, chưa đăng
  "on_time", // đã đăng, không muộn hơn ngày hẹn
  "late", // đã đăng, sau ngày hẹn
  "cancelled",
] as const;
export type DueState = (typeof DUE_STATES)[number];

export const PILLARS = ["guide", "proof", "ecosystem"] as const;
export type Pillar = (typeof PILLARS)[number];

export const PRODUCTS = ["singapore", "vietnam", "both"] as const;
export type Product = (typeof PRODUCTS)[number];

export const LANGUAGES = ["vi", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

export const CHANNEL_KINDS = [
  "website",
  "linkedin",
  "facebook",
  "tiktok",
  "zalo",
  "youtube",
  "email",
  "press",
] as const;
export type ChannelKind = (typeof CHANNEL_KINDS)[number];

export const TARGET_PERIODS = ["week", "month", "quarter", "none"] as const;
export type TargetPeriod = (typeof TARGET_PERIODS)[number];

export const PUBLISH_VIA = ["manual", "auto"] as const;
export type PublishVia = (typeof PUBLISH_VIA)[number];

export const EVENT_TYPES = [
  "created",
  "edited",
  "assigned",
  "rescheduled",
  "media_changed",
  "status_changed",
  "published",
  "publish_corrected",
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const ASSET_KINDS = ["image", "video", "document", "other"] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

/** Người đang đăng nhập. */
/** title: chức danh để hiển thị, không ảnh hưởng quyền. */
export type Actor = { id: string; name: string; email: string; role: Role; title?: string | null };

export type AssetView = {
  id: string;
  name: string;
  kind: AssetKind;
  mimeType: string;
  sizeBytes: number | null;
  folderPath: string;
  webViewLink: string | null;
  driveModifiedAt: Date | null;
  /** Đã bị xoá hoặc chuyển khỏi thư mục Drive. */
  missing: boolean;
  /** Số bài (không tính bài huỷ) đang dùng tài liệu này. */
  usedCount: number;
};

export type ChannelView = {
  id: string;
  name: string;
  kind: ChannelKind;
  language: Language;
  product: Product;
  url: string | null;
  targetMin: number;
  targetMax: number;
  targetPeriod: TargetPeriod;
  active: boolean;
  note: string | null;
};

export type MemberView = {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Chức danh để hiển thị, không ảnh hưởng quyền. Báo cáo đã chốt từ trước có thể không có trường này. */
  title?: string | null;
  active: boolean;
};

export type PostView = {
  id: string;
  groupId: string | null;
  title: string;
  brief: string | null;
  caption: string | null;
  channel: ChannelView;
  pillar: Pillar;
  product: Product;
  language: Language;
  status: PostStatus;
  dueState: DueState;
  assignee: MemberView | null;
  scheduledAt: Date;
  publishedAt: Date | null;
  publishedUrl: string | null;
  publishedBy: MemberView | null;
  reviewNote: string | null;
  /** Cần giám đốc đọc kỹ trước khi duyệt. */
  important: boolean;
  media: AssetView[];
  version: number;
};

export type PostEventView = {
  id: string;
  type: EventType;
  actorName: string;
  fromStatus: PostStatus | null;
  toStatus: PostStatus | null;
  note: string | null;
  at: Date;
};

export type ChannelWeekRow = {
  channel: ChannelView;
  /** Bài hẹn trong tuần, không tính bài huỷ. */
  planned: number;
  /** Trong số planned: đã đăng (dù đăng lúc nào). */
  published: number;
  onTime: number;
  late: number;
  due: number;
  overdue: number;
  upcoming: number;
  /** Bài có ngày ĐĂNG THẬT rơi vào tuần này, kể cả bài hẹn tuần khác. */
  actualInWeek: number;
  /** Tiến độ so với nhịp mục tiêu trong kỳ của kênh (tuần, tháng hoặc quý chứa tuần này). */
  target: { min: number; max: number; period: TargetPeriod; actual: number } | null;
};

export type MemberWeekRow = {
  member: MemberView | null; // null = chưa giao ai
  planned: number;
  published: number;
  onTime: number;
  late: number;
  overdue: number;
};

export type WeekReport = {
  weekStart: string; // yyyy-MM-dd, thứ Hai, giờ Việt Nam
  weekEnd: string; // yyyy-MM-dd, Chủ nhật
  generatedAt: string; // ISO
  totals: Omit<ChannelWeekRow, "channel" | "target">;
  /** onTime / (planned - upcoming - due); null khi mẫu số bằng 0. */
  onTimeRate: number | null;
  channels: ChannelWeekRow[];
  members: MemberWeekRow[];
  pillars: { pillar: Pillar; planned: number; published: number }[];
};

/** Một dòng bài trong báo cáo tuần: JSON thuần (thời điểm là chuỗi ISO) để đóng băng được khi chốt tuần. */
export type ReportPostRow = {
  id: string;
  title: string;
  channelId: string;
  channelName: string;
  assigneeName: string | null;
  status: PostStatus;
  dueState: DueState;
  scheduledAt: string; // ISO
  publishedAt: string | null; // ISO
  publishedUrl: string | null;
  publishedByName: string | null;
  /** Đăng thật trong tuần này nhưng hẹn ở tuần khác. */
  carriedOver: boolean;
};

/** Nội dung đóng băng khi chốt tuần (cột weekly_report.snapshot). */
export type WeekSnapshot = { report: WeekReport; posts: ReportPostRow[] };

/** Mọi server action trả về dạng này; lỗi nghiệp vụ là mã, câu chữ nằm ở src/content/vi.ts. */
export type ErrorCode =
  | "unauthenticated"
  | "forbidden"
  | "not_found"
  | "invalid_input"
  | "invalid_transition"
  | "conflict" // version cũ: người khác vừa sửa
  | "missing_assignee"
  | "missing_url"
  | "invalid_url"
  | "future_publish_date"
  | "last_admin"
  | "drive_not_configured"
  | "drive_failed"
  | "unexpected";
export type Result<T = undefined> =
  | { ok: true; data: T }
  | { ok: false; error: ErrorCode; fields?: Record<string, string[]> };
