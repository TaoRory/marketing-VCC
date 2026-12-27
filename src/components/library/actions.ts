"use server";

// Đọc dữ liệu cho hộp chọn tư liệu và hộp chọn bài (client). Chỉ đọc; mọi lệnh ghi đi qua src/server/actions.ts.

import { z } from "zod";
import { ASSET_KINDS, type AssetView, type PostView, type Result } from "@/domain/types";
import { isYmd, weekRange } from "@/domain/week";
import { canEdit } from "@/domain/workflow";
import { getAssetsByIds, listAssets } from "@/server/library";
import { listPosts } from "@/server/posts";
import { getActor } from "@/server/session";

async function read<T>(fn: (actor: NonNullable<Awaited<ReturnType<typeof getActor>>>) => Promise<T>): Promise<Result<T>> {
  try {
    const actor = await getActor();
    if (!actor) return { ok: false, error: "unauthenticated" };
    return { ok: true, data: await fn(actor) };
  } catch (error) {
    if (error instanceof z.ZodError) return { ok: false, error: "invalid_input" };
    console.error("[library] read failed", error);
    return { ok: false, error: "unexpected" };
  }
}

const assetFilter = z.object({
  q: z.string().max(200).optional(),
  kind: z.enum(ASSET_KINDS).optional(),
  folder: z.string().max(1000).optional(),
  usage: z.enum(["unused", "used"]).optional(),
  page: z.number().int().min(1).optional(),
});
export type AssetFilter = z.input<typeof assetFilter>;
export type AssetPage = { items: AssetView[]; total: number; folders: string[] };

const PICKER_PAGE_SIZE = 12;

/** Tư liệu còn trên Drive, để chọn gắn vào bài. */
export async function findAssetsAction(filter: AssetFilter): Promise<Result<AssetPage & { pageSize: number }>> {
  return read(async () => ({
    ...(await listAssets({ ...assetFilter.parse(filter), missing: false, pageSize: PICKER_PAGE_SIZE })),
    pageSize: PICKER_PAGE_SIZE,
  }));
}

export async function assetsByIdsAction(ids: string[]): Promise<Result<AssetView[]>> {
  return read(() => getAssetsByIds(z.array(z.string()).max(500).parse(ids)));
}

export async function postsUsingAssetAction(assetId: string): Promise<Result<PostView[]>> {
  return read(async () => (await listPosts({ assetId: z.string().parse(assetId) })).filter((p) => p.status !== "cancelled"));
}

const fold = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[Đđ]/g, "d").toLowerCase();

const postFilter = z.object({
  q: z.string().max(200).optional(),
  week: z.string().refine(isYmd).optional(),
  channelId: z.string().max(100).optional(),
});
const MAX_POSTS = 30;

/** Bài mà người đang đăng nhập được sửa tư liệu; bài sắp tới trước, rồi tới bài đã qua gần nhất. */
export async function findAttachablePostsAction(
  filter: z.input<typeof postFilter>,
): Promise<Result<{ posts: PostView[]; total: number }>> {
  return read(async (actor) => {
    const { q, week, channelId } = postFilter.parse(filter);
    const words = fold(q ?? "").split(/\s+/).filter(Boolean);
    const posts = (
      await listPosts({
        ...(week ? weekRange(week) : {}),
        channelId,
        assigneeId: actor.role === "admin" ? undefined : actor.id,
        status: ["planned", "in_progress", "in_review", "changes_requested", "approved"],
      })
    ).filter((p) => canEdit(actor, p).fields.includes("assetIds") && words.every((w) => fold(p.title).includes(w)));
    const startOfToday = Date.now() - 24 * 60 * 60 * 1000;
    const upcoming = posts.filter((p) => p.scheduledAt.getTime() >= startOfToday);
    const past = posts.filter((p) => p.scheduledAt.getTime() < startOfToday).reverse();
    return { posts: [...upcoming, ...past].slice(0, MAX_POSTS), total: posts.length };
  });
}
