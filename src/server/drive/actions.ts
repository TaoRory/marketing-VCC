"use server";

import { revalidatePath } from "next/cache";
import type { Result } from "@/domain/types";
import { getActor } from "@/server/session";
import { type SyncCounts, syncDrive } from "./sync";

export async function syncDriveAction(): Promise<Result<SyncCounts>> {
  const actor = await getActor();
  if (!actor) return { ok: false, error: "unauthenticated" };
  if (actor.role !== "admin") return { ok: false, error: "forbidden" };
  const result = await syncDrive();
  // Cảnh báo "file đã mất" hiện ở nhiều trang, không riêng kho tư liệu.
  revalidatePath("/", "layout");
  return result;
}
