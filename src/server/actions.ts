"use server";

// Server actions cho giao diện: đọc phiên (getActor), gọi hàm nghiệp vụ, làm mới trang khi ghi thành công.
// Mọi đầu vào từ trình duyệt đều đi qua kiểm tra zod và kiểm quyền trong hàm nghiệp vụ.

import { revalidatePath } from "next/cache";
import type { Actor, ChannelView, MemberView, PostStatus, PostView, Result, Role } from "../domain/types";
import { addMember, updateChannel, updateMember, type ChannelPatch } from "./admin";
import {
  correctPublished,
  createPosts,
  recordPublished,
  revertPublished,
  transitionPost,
  updatePost,
  type CreatePostsInput,
  type PostPatch,
  type PublishInput,
} from "./posts";
import { closeWeek, recloseWeek, type ClosedReport } from "./reports";
import { getActor } from "./session";

async function withActor<T>(fn: (actor: Actor) => Promise<Result<T>>): Promise<Result<T>> {
  try {
    const actor = await getActor();
    if (!actor) return { ok: false, error: "unauthenticated" };
    const r = await fn(actor);
    // Số liệu bài ảnh hưởng nhiều trang (tuần, lịch, việc của tôi, báo cáo): làm mới toàn bộ.
    if (r.ok) revalidatePath("/", "layout");
    return r;
  } catch (e) {
    console.error("[actions] unexpected error", e);
    return { ok: false, error: "unexpected" };
  }
}

export async function createPostsAction(input: CreatePostsInput): Promise<Result<{ ids: string[] }>> {
  return withActor((a) => createPosts(a, input));
}

export async function updatePostAction(id: string, version: number, patch: PostPatch): Promise<Result<PostView>> {
  return withActor((a) => updatePost(a, id, version, patch));
}

export async function transitionPostAction(
  id: string,
  version: number,
  to: PostStatus,
  note?: string | null,
): Promise<Result<PostView>> {
  return withActor((a) => transitionPost(a, id, version, to, note));
}

export async function recordPublishedAction(
  id: string,
  version: number,
  input: { url?: string | null; publishedAt: string; note?: string | null },
): Promise<Result<PostView>> {
  // Từ giao diện luôn là ghi nhận tay; đăng tự động sau này gọi recordPublished trực tiếp với via "auto".
  const i: PublishInput = { url: input?.url, publishedAt: input?.publishedAt, note: input?.note, via: "manual" };
  return withActor((a) => recordPublished(a, id, version, i));
}

export async function correctPublishedAction(
  id: string,
  version: number,
  input: { url?: string | null; publishedAt: string; note?: string | null },
): Promise<Result<PostView>> {
  return withActor((a) => correctPublished(a, id, version, input));
}

export async function revertPublishedAction(id: string, version: number, note: string): Promise<Result<PostView>> {
  return withActor((a) => revertPublished(a, id, version, note));
}

export async function closeWeekAction(
  weekStart: string,
  notes: { highlights?: string | null; issues?: string | null; nextWeek?: string | null } = {},
): Promise<Result<ClosedReport>> {
  return withActor((a) => closeWeek(a, weekStart, notes));
}

/** closedAt: thời điểm chốt người dùng đang thấy (ClosedReport.closedAt.toISOString()). */
export async function recloseWeekAction(
  weekStart: string,
  closedAt: string,
  notes: { highlights?: string | null; issues?: string | null; nextWeek?: string | null },
): Promise<Result<ClosedReport>> {
  return withActor((a) => recloseWeek(a, weekStart, closedAt, notes));
}

/** patch: chỉ các trường đã đổi; expected: giá trị người dùng đã thấy cho các trường đó. */
export async function updateChannelAction(
  id: string,
  patch: ChannelPatch,
  expected: Partial<ChannelView>,
): Promise<Result<ChannelView>> {
  return withActor((a) => updateChannel(a, id, patch, expected));
}

export async function addMemberAction(input: { email: string; name: string; role: Role; title?: string | null }): Promise<Result<MemberView>> {
  return withActor((a) => addMember(a, input));
}

/** patch: chỉ các trường đã đổi; expected: giá trị người dùng đã thấy cho các trường đó. */
export async function updateMemberAction(
  id: string,
  patch: { email?: string; name?: string; role?: Role; title?: string | null; active?: boolean },
  expected: { email?: string; name?: string; role?: Role; title?: string | null; active?: boolean },
): Promise<Result<MemberView>> {
  return withActor((a) => updateMember(a, id, patch, expected));
}
