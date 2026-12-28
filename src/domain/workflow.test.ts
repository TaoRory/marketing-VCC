import { describe, expect, it } from "vitest";
import { CHANNEL_KINDS, POST_STATUSES, type Actor, type PostStatus } from "./types";
import {
  allowedTransitions,
  canEdit,
  needsCarefulReview,
  checkCorrectPublished,
  checkPublishProof,
  checkPublishedUrl,
  checkRecordPublished,
  checkRevertPublished,
  checkTransition,
  urlRequired,
} from "./workflow";

const admin: Actor = { id: "a0000000-0000-4000-8000-000000000001", name: "Sếp", email: "a@x.vn", role: "admin" };
const editor: Actor = { id: "e0000000-0000-4000-8000-000000000002", name: "Lan", email: "l@x.vn", role: "editor" };
const other: Actor = { id: "e0000000-0000-4000-8000-000000000003", name: "Minh", email: "m@x.vn", role: "editor" };

// Bảng kỳ vọng viết tay theo SPEC (không suy ra từ code).
const ADMIN: Record<PostStatus, PostStatus[]> = {
  planned: ["in_progress", "published", "cancelled"],
  in_progress: ["in_review", "published", "cancelled"],
  in_review: ["approved", "changes_requested", "published", "cancelled"],
  changes_requested: ["in_review", "in_progress", "published", "cancelled"],
  approved: ["published", "changes_requested", "cancelled"],
  published: [],
  cancelled: ["planned"],
};
const ASSIGNEE: Record<PostStatus, PostStatus[]> = {
  planned: ["in_progress"],
  in_progress: ["in_review"],
  in_review: [],
  changes_requested: ["in_review", "in_progress"],
  approved: ["published"],
  published: [],
  cancelled: [],
};
const NOBODY: Record<PostStatus, PostStatus[]> = {
  planned: [],
  in_progress: [],
  in_review: [],
  changes_requested: [],
  approved: [],
  published: [],
  cancelled: [],
};

const roles = [
  { label: "admin", actor: admin, allowed: ADMIN },
  { label: "editor được giao", actor: editor, allowed: ASSIGNEE },
  { label: "editor khác", actor: other, allowed: NOBODY },
];

describe("ma trận chuyển trạng thái đầy đủ (7 x 7 x 3 vai)", () => {
  for (const { label, actor, allowed } of roles) {
    for (const from of POST_STATUSES) {
      for (const to of POST_STATUSES) {
        const expected = allowed[from].includes(to)
          ? null
          : ADMIN[from].includes(to)
            ? "forbidden"
            : "invalid_transition";
        it(`${label}: ${from} → ${to} = ${expected ?? "được"}`, () => {
          expect(checkTransition(actor, { status: from, assigneeId: editor.id }, to)).toBe(expected);
          // Cùng kết quả khi đưa vào dạng PostView (assignee object)
          expect(checkTransition(actor, { status: from, assignee: { id: editor.id } }, to)).toBe(expected);
        });
      }
    }
  }

  it("allowedTransitions khớp bảng", () => {
    for (const { actor, allowed } of roles) {
      for (const from of POST_STATUSES) {
        expect(new Set(allowedTransitions(actor, { status: from, assigneeId: editor.id }))).toEqual(
          new Set(allowed[from]),
        );
      }
    }
  });
});

describe("rời planned cần người được giao", () => {
  it("admin chuyển bài chưa giao: missing_assignee, trừ khi huỷ hoặc ghi nhận đã đăng", () => {
    const p = { status: "planned" as const, assigneeId: null };
    expect(checkTransition(admin, p, "in_progress")).toBe("missing_assignee");
    expect(checkTransition(admin, p, "published")).toBeNull();
    expect(checkRecordPublished(admin, p)).toBeNull();
    expect(checkRecordPublished(editor, p)).toBe("forbidden");
    expect(checkTransition(admin, p, "cancelled")).toBeNull();
    // vẫn liệt kê để giao diện giải thích lý do
    expect(allowedTransitions(admin, p)).toEqual(expect.arrayContaining(["in_progress", "published", "cancelled"]));
  });
  it("editor với bài chưa giao: forbidden (không phải người được giao)", () => {
    expect(checkTransition(editor, { status: "planned", assigneeId: null }, "in_progress")).toBe("forbidden");
  });
  it("cancelled → planned không cần người được giao", () => {
    expect(checkTransition(admin, { status: "cancelled", assigneeId: null }, "planned")).toBeNull();
  });
});

describe("ghi nhận đã đăng", () => {
  it("người được giao chỉ từ approved; admin mọi trạng thái trừ cancelled/published", () => {
    for (const s of POST_STATUSES) {
      const p = { status: s, assigneeId: editor.id };
      expect(checkRecordPublished(editor, p)).toBe(s === "approved" ? null : ADMIN[s].includes("published") ? "forbidden" : "invalid_transition");
      expect(checkRecordPublished(admin, p)).toBe(s === "published" || s === "cancelled" ? "invalid_transition" : null);
      expect(checkRecordPublished(other, p)).toBe(ADMIN[s].includes("published") ? "forbidden" : "invalid_transition");
    }
  });
  it("sửa thông tin đăng: chỉ admin, chỉ bài đã đăng", () => {
    expect(checkCorrectPublished(admin, { status: "published" })).toBeNull();
    expect(checkCorrectPublished(admin, { status: "approved" })).toBe("invalid_transition");
    expect(checkCorrectPublished(editor, { status: "published", assigneeId: editor.id })).toBe("forbidden");
  });
  it("URL bắt buộc, chỉ http/https", () => {
    expect(checkPublishedUrl("")).toBe("missing_url");
    expect(checkPublishedUrl("   ")).toBe("missing_url");
    expect(checkPublishedUrl(undefined)).toBe("missing_url");
    expect(checkPublishedUrl("ftp://x.vn/a")).toBe("invalid_url");
    expect(checkPublishedUrl("javascript:alert(1)")).toBe("invalid_url");
    expect(checkPublishedUrl("không phải link")).toBe("invalid_url");
    expect(checkPublishedUrl("https://www.facebook.com/vietcham/posts/1")).toBeNull();
    expect(checkPublishedUrl("http://vietcham.vn/bai-viet")).toBeNull();
  });
});

describe("needsCarefulReview", () => {
  it("chỉ tô đỏ bài quan trọng cho tới khi được duyệt", () => {
    const red = POST_STATUSES.filter((status) => needsCarefulReview({ important: true, status }));
    expect(red).toEqual(["planned", "in_progress", "in_review", "changes_requested"]);
    expect(POST_STATUSES.some((status) => needsCarefulReview({ important: false, status }))).toBe(false);
  });
});

describe("canEdit", () => {
  const ALL = ["title", "brief", "caption", "pillar", "product", "language", "channelId", "assigneeId", "scheduledAt", "assetIds", "important"];
  for (const s of POST_STATUSES) {
    it(`trạng thái ${s}`, () => {
      const p = { status: s, assigneeId: editor.id };
      const adminFields = s === "published" || s === "cancelled" ? [] : ALL;
      expect(canEdit(admin, p)).toEqual({ any: adminFields.length > 0, fields: adminFields });
      const editorFields = ["planned", "in_progress", "changes_requested"].includes(s) ? ["caption", "assetIds"] : [];
      expect(canEdit(editor, p)).toEqual({ any: editorFields.length > 0, fields: editorFields });
      expect(canEdit(other, p)).toEqual({ any: false, fields: [] });
    });
  }
});

describe("bằng chứng đã đăng theo loại kênh", () => {
  it("urlRequired: chỉ email và zalo được bỏ trống link", () => {
    expect(CHANNEL_KINDS.filter((k) => !urlRequired(k))).toEqual(["zalo", "email"]);
  });
  it("checkPublishProof", () => {
    expect(checkPublishProof("facebook", "", "đã đăng")).toBe("missing_url");
    expect(checkPublishProof("facebook", "https://fb.com/1", null)).toBeNull();
    expect(checkPublishProof("email", "", "")).toBe("missing_url");
    expect(checkPublishProof("email", null, "   ")).toBe("missing_url");
    expect(checkPublishProof("email", undefined, "Gửi qua Mailchimp chiến dịch #12")).toBeNull();
    expect(checkPublishProof("zalo", "", "Tin nhắn OA 10:00")).toBeNull();
    expect(checkPublishProof("zalo", "ftp://x", "có ghi chú")).toBe("invalid_url"); // có link thì link phải hợp lệ
    expect(checkPublishProof("email", "https://mailchi.mp/x", null)).toBeNull();
  });
  it("checkRevertPublished: chỉ admin, chỉ bài đã đăng", () => {
    expect(checkRevertPublished(admin, { status: "published" })).toBeNull();
    expect(checkRevertPublished(admin, { status: "approved" })).toBe("invalid_transition");
    expect(checkRevertPublished(editor, { status: "published", assigneeId: editor.id })).toBe("forbidden");
  });
});
