import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
  date,
} from "drizzle-orm/pg-core";
import {
  ASSET_KINDS,
  CHANNEL_KINDS,
  EVENT_TYPES,
  LANGUAGES,
  PILLARS,
  POST_STATUSES,
  PRODUCTS,
  PUBLISH_VIA,
  ROLES,
  TARGET_PERIODS,
  type WeekReport,
  type WeekSnapshot,
} from "../domain/types";
import type { YearPlan } from "../domain/year-plan";

const ts = (name: string) => timestamp(name, { withTimezone: true });

export const roleEnum = pgEnum("role", ROLES);
export const postStatusEnum = pgEnum("post_status", POST_STATUSES);
export const pillarEnum = pgEnum("pillar", PILLARS);
export const productEnum = pgEnum("product", PRODUCTS);
export const languageEnum = pgEnum("language", LANGUAGES);
export const channelKindEnum = pgEnum("channel_kind", CHANNEL_KINDS);
export const targetPeriodEnum = pgEnum("target_period", TARGET_PERIODS);
export const publishViaEnum = pgEnum("publish_via", PUBLISH_VIA);
export const eventTypeEnum = pgEnum("event_type", EVENT_TYPES);
export const assetKindEnum = pgEnum("asset_kind", ASSET_KINDS);

/* ---------- Bảng của better-auth (tên cột theo tài liệu của thư viện) ---------- */
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: ts("expires_at").notNull(),
  token: text("token").notNull().unique(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: ts("access_token_expires_at"),
  refreshTokenExpiresAt: ts("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/* ---------- Nghiệp vụ ---------- */

/** Danh sách được phép vào app. Tách khỏi `user` để sếp giao việc được trước khi nhân viên đăng nhập lần đầu. */
export const member = pgTable("member", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(), // luôn chữ thường
  name: text("name").notNull(),
  role: roleEnum("role").notNull().default("editor"),
  /** Chức danh để hiển thị, ví dụ "Giám đốc". Không ảnh hưởng quyền; null thì hiện tên vai trò. */
  title: text("title"),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const channel = pgTable("channel", {
  id: text("id").primaryKey(), // slug, ví dụ "facebook-page"
  name: text("name").notNull(),
  kind: channelKindEnum("kind").notNull(),
  language: languageEnum("language").notNull(),
  product: productEnum("product").notNull(),
  url: text("url"),
  targetMin: integer("target_min").notNull().default(0),
  targetMax: integer("target_max").notNull().default(0),
  targetPeriod: targetPeriodEnum("target_period").notNull().default("none"),
  /** Để dành cho giai đoạn đăng tự động; hiện mọi kênh là "manual". */
  publishVia: publishViaEnum("publish_via").notNull().default("manual"),
  note: text("note"),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const mediaAsset = pgTable(
  "media_asset",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    driveFileId: text("drive_file_id").notNull().unique(),
    name: text("name").notNull(),
    mimeType: text("mime_type").notNull(),
    kind: assetKindEnum("kind").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    folderPath: text("folder_path").notNull().default(""), // "2027/Tháng 1", rỗng = thư mục gốc
    webViewLink: text("web_view_link"),
    driveCreatedAt: ts("drive_created_at"),
    driveModifiedAt: ts("drive_modified_at"),
    missingAt: ts("missing_at"),
    syncedAt: ts("synced_at").notNull().defaultNow(),
  },
  (t) => [index("media_asset_folder_idx").on(t.folderPath)],
);

export const driveSyncRun = pgTable("drive_sync_run", {
  id: uuid("id").primaryKey().defaultRandom(),
  startedAt: ts("started_at").notNull().defaultNow(),
  finishedAt: ts("finished_at"),
  ok: boolean("ok"),
  added: integer("added").notNull().default(0),
  updated: integer("updated").notNull().default(0),
  missing: integer("missing").notNull().default(0),
  error: text("error"),
});

export const post = pgTable(
  "post",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** Cùng một nội dung đăng nhiều kênh: mỗi kênh một dòng, chung groupId. */
    groupId: uuid("group_id"),
    /** Khoá chống nhập trùng khi nạp kế hoạch có sẵn. */
    importKey: text("import_key").unique(),
    title: text("title").notNull(),
    brief: text("brief"),
    caption: text("caption"),
    channelId: text("channel_id").notNull().references(() => channel.id),
    pillar: pillarEnum("pillar").notNull(),
    product: productEnum("product").notNull(),
    language: languageEnum("language").notNull(),
    status: postStatusEnum("status").notNull().default("planned"),
    assigneeId: uuid("assignee_id").references(() => member.id),
    createdById: uuid("created_by_id").references(() => member.id),
    scheduledAt: ts("scheduled_at").notNull(),
    publishedAt: ts("published_at"),
    publishedUrl: text("published_url"),
    publishedById: uuid("published_by_id").references(() => member.id),
    publishedVia: publishViaEnum("published_via"),
    externalId: text("external_id"), // id bài trên nền tảng, dùng khi có đăng tự động
    reviewNote: text("review_note"),
    /** Bài cần giám đốc đọc kỹ trước khi duyệt: tô đỏ trong lịch và danh sách việc. */
    important: boolean("important").notNull().default(false),
    version: integer("version").notNull().default(1),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("post_scheduled_idx").on(t.scheduledAt),
    index("post_published_idx").on(t.publishedAt),
    index("post_assignee_idx").on(t.assigneeId, t.status),
  ],
);

export const postMedia = pgTable(
  "post_media",
  {
    postId: uuid("post_id").notNull().references(() => post.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id").notNull().references(() => mediaAsset.id),
    position: integer("position").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.postId, t.assetId] }), index("post_media_asset_idx").on(t.assetId)],
);

export const postEvent = pgTable(
  "post_event",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postId: uuid("post_id").notNull().references(() => post.id, { onDelete: "cascade" }),
    actorId: uuid("actor_id").references(() => member.id), // null = hệ thống
    type: eventTypeEnum("type").notNull(),
    fromStatus: postStatusEnum("from_status"),
    toStatus: postStatusEnum("to_status"),
    note: text("note"),
    at: ts("at").notNull().defaultNow(),
  },
  (t) => [index("post_event_post_idx").on(t.postId, t.at)],
);

/** Báo cáo tuần đã chốt: số liệu đóng băng, sửa bài sau đó không làm đổi báo cáo. */
export const weeklyReport = pgTable("weekly_report", {
  weekStart: date("week_start").primaryKey(),
  /** Dạng cũ (trước khi đóng băng danh sách bài) chỉ là WeekReport; đọc qua getClosedReport để được chuẩn hoá. */
  snapshot: jsonb("snapshot").$type<WeekSnapshot | WeekReport>().notNull(),
  highlights: text("highlights"),
  issues: text("issues"),
  nextWeek: text("next_week"),
  closedById: uuid("closed_by_id").references(() => member.id),
  closedAt: ts("closed_at").notNull().defaultNow(),
});

/** Chủ đề cả năm theo quý, tháng, tuần. Chưa sửa được trong app: file content/year-plan-*.json là bản gốc, nạp lại bằng db:seed. */
export const yearPlan = pgTable("year_plan", {
  year: integer("year").primaryKey(),
  content: jsonb("content").$type<YearPlan>().notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
