// Luật chuyển trạng thái và quyền sửa bài. Thuần, dùng chung cho server và giao diện.
// Bảng chuyển trạng thái: docs/SPEC.md, mục "Luật nghiệp vụ".

import type { Actor, ChannelKind, ErrorCode, PostStatus } from "./types";

/** Còn phải đọc kỹ: bài quan trọng chưa được duyệt. Duyệt xong thì thôi tô đỏ, chỉ còn nhãn. */
export const needsCarefulReview = (post: { important: boolean; status: PostStatus }): boolean =>
  post.important && !["approved", "published", "cancelled"].includes(post.status);

/** Đủ thông tin để xét quyền: nhận PostView (assignee) hoặc dòng DB (assigneeId). */
export type WorkflowPost = {
  status: PostStatus;
  assigneeId?: string | null;
  assignee?: { id: string } | null;
};

type Who = "assignee" | "admin";

/** Các bước theo đúng bảng trong SPEC. Không gồm lối tắt ghi nhận đã đăng của admin. */
const TABLE: { from: PostStatus[]; to: PostStatus; who: Who[] }[] = [
  { from: ["planned"], to: "in_progress", who: ["assignee", "admin"] },
  { from: ["in_progress", "changes_requested"], to: "in_review", who: ["assignee", "admin"] },
  { from: ["changes_requested"], to: "in_progress", who: ["assignee", "admin"] },
  { from: ["in_review"], to: "approved", who: ["admin"] },
  { from: ["in_review"], to: "changes_requested", who: ["admin"] },
  { from: ["approved"], to: "published", who: ["assignee", "admin"] },
  { from: ["approved"], to: "changes_requested", who: ["admin"] },
  {
    from: ["planned", "in_progress", "in_review", "changes_requested", "approved"],
    to: "cancelled",
    who: ["admin"],
  },
  { from: ["cancelled"], to: "planned", who: ["admin"] },
];

/** Admin ghi nhận đã đăng từ mọi trạng thái trừ cancelled, published (bài đăng trước khi cập nhật app). */
const ADMIN_PUBLISH_FROM: PostStatus[] = ["planned", "in_progress", "in_review", "changes_requested", "approved"];

/** Trạng thái chuyển sang mà bắt buộc có ghi chú. */
export const NOTE_REQUIRED: PostStatus[] = ["changes_requested"];

export const EDITABLE_FIELDS = [
  "title",
  "brief",
  "caption",
  "pillar",
  "product",
  "language",
  "channelId",
  "assigneeId",
  "scheduledAt",
  "assetIds",
  "important",
] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

/** Editor chỉ sửa caption và tư liệu. */
export const EDITOR_FIELDS: EditableField[] = ["caption", "assetIds"];

/** Trạng thái editor (người được giao) còn sửa được. in_review: đang chờ duyệt nên khoá. */
const EDITOR_EDIT_STATUSES: PostStatus[] = ["planned", "in_progress", "changes_requested"];

export function assigneeIdOf(post: WorkflowPost): string | null {
  if (post.assigneeId !== undefined) return post.assigneeId;
  return post.assignee?.id ?? null;
}

export function isAssignee(actor: Actor, post: WorkflowPost): boolean {
  const a = assigneeIdOf(post);
  return a !== null && a === actor.id;
}

function roleAllows(actor: Actor, post: WorkflowPost, who: Who[]): boolean {
  if (actor.role === "admin" && who.includes("admin")) return true;
  return who.includes("assignee") && isAssignee(actor, post);
}

function inTable(from: PostStatus, to: PostStatus): Who[] | null {
  const row = TABLE.find((r) => r.to === to && r.from.includes(from));
  return row ? row.who : null;
}

/**
 * Xét một bước chuyển. Trả mã lỗi hoặc null khi được phép.
 * - invalid_transition: bước không có trong bảng (với bất kỳ ai);
 * - forbidden: có trong bảng nhưng người này không được làm;
 * - missing_assignee: rời planned mà bài chưa có người được giao (trừ khi huỷ, hoặc admin ghi nhận đã đăng).
 * Không xét điều kiện riêng của "published" (URL, giờ đăng) và ghi chú: xem recordPublished, NOTE_REQUIRED.
 */
export function checkTransition(actor: Actor, post: WorkflowPost, to: PostStatus): ErrorCode | null {
  const from = post.status;
  if (from === to) return "invalid_transition";
  const who = inTable(from, to);
  const adminShortcut = to === "published" && ADMIN_PUBLISH_FROM.includes(from);
  if (!who && !adminShortcut) return "invalid_transition";
  const allowed = (who !== null && roleAllows(actor, post, who)) || (adminShortcut && actor.role === "admin");
  if (!allowed) return "forbidden";
  // Rời planned cần người được giao, trừ khi huỷ và trừ lối tắt ghi nhận đã đăng của admin
  // (bài đăng trước khi cập nhật app; published_by_id vẫn ghi ai ghi nhận, báo cáo xếp bài vào dòng "chưa giao").
  if (from === "planned" && to !== "cancelled" && to !== "published" && assigneeIdOf(post) === null) {
    return "missing_assignee";
  }
  return null;
}

/**
 * Các trạng thái người này được chuyển bài sang, theo bảng và vai trò (gồm lối tắt published của admin).
 * Điều kiện phụ như thiếu người được giao không loại khỏi danh sách: giao diện hỏi `checkTransition`
 * để biết lý do (missing_assignee) và hiển thị nút ở trạng thái vô hiệu kèm giải thích.
 */
export function allowedTransitions(actor: Actor, post: WorkflowPost): PostStatus[] {
  const out: PostStatus[] = [];
  const order: PostStatus[] = [
    "in_progress",
    "in_review",
    "changes_requested",
    "approved",
    "published",
    "planned",
    "cancelled",
  ];
  for (const to of order) {
    const err = checkTransition(actor, post, to);
    if (err === null || err === "missing_assignee") out.push(to);
  }
  return out;
}

/** Trường người này được sửa trên bài. any = sửa được ít nhất một trường. */
export function canEdit(actor: Actor, post: WorkflowPost): { any: boolean; fields: EditableField[] } {
  let fields: EditableField[] = [];
  if (actor.role === "admin") {
    if (post.status !== "published" && post.status !== "cancelled") fields = [...EDITABLE_FIELDS];
  } else if (isAssignee(actor, post) && EDITOR_EDIT_STATUSES.includes(post.status)) {
    fields = [...EDITOR_FIELDS];
  }
  return { any: fields.length > 0, fields };
}

/** Ai được ghi nhận đã đăng (trước khi xét URL và giờ đăng). */
export function checkRecordPublished(actor: Actor, post: WorkflowPost): ErrorCode | null {
  return checkTransition(actor, post, "published");
}

/** Chỉ admin sửa link/giờ đăng, và chỉ khi bài đã published. */
export function checkCorrectPublished(actor: Actor, post: WorkflowPost): ErrorCode | null {
  if (actor.role !== "admin") return "forbidden";
  if (post.status !== "published") return "invalid_transition";
  return null;
}

/** URL bài đã đăng: bắt buộc, http hoặc https, có host. */
export function checkPublishedUrl(url: unknown): ErrorCode | null {
  if (typeof url !== "string" || url.trim() === "") return "missing_url";
  try {
    const u = new URL(url.trim());
    if ((u.protocol !== "http:" && u.protocol !== "https:") || !u.hostname) return "invalid_url";
    return null;
  } catch {
    return "invalid_url";
  }
}

/** Kênh không có đường dẫn công khai cho từng bài (email, Zalo OA): thiếu link thì cần ghi chú bằng chứng. */
const NO_PUBLIC_LINK: ChannelKind[] = ["email", "zalo"];

/** Kênh này có bắt buộc link bài đã đăng không. */
export function urlRequired(kind: ChannelKind): boolean {
  return !NO_PUBLIC_LINK.includes(kind);
}

/**
 * Bằng chứng đã đăng: kênh cần link thì link http/https bắt buộc; kênh email/zalo được bỏ trống link
 * nhưng khi đó phải có ghi chú mô tả bằng chứng. Thiếu cả hai: missing_url. Có link thì link phải hợp lệ.
 */
export function checkPublishProof(kind: ChannelKind, url: unknown, note: unknown): ErrorCode | null {
  const hasUrl = typeof url === "string" && url.trim() !== "";
  const hasNote = typeof note === "string" && note.trim() !== "";
  if (!hasUrl && !urlRequired(kind)) return hasNote ? null : "missing_url";
  return checkPublishedUrl(url);
}

/** Chỉ admin đưa bài đã đăng (đánh dấu nhầm) về approved. */
export function checkRevertPublished(actor: Actor, post: WorkflowPost): ErrorCode | null {
  if (actor.role !== "admin") return "forbidden";
  if (post.status !== "published") return "invalid_transition";
  return null;
}
