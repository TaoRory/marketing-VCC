import { createHash, timingSafeEqual } from "node:crypto";
import type { ErrorCode } from "@/domain/types";
import { env } from "@/lib/env";
import { syncDrive } from "@/server/library";

export const maxDuration = 300;

const STATUS: Partial<Record<ErrorCode, number>> = { conflict: 409, drive_not_configured: 503, drive_failed: 502 };
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function POST(request: Request) {
  const secret = env("CRON_SECRET").CRON_SECRET;
  const given = request.headers.get("authorization") ?? "";
  // So trên mã băm để hai bên luôn cùng độ dài.
  if (!secret || !timingSafeEqual(digest(given), digest(`Bearer ${secret}`))) {
    return Response.json({ ok: false, error: "unauthenticated" }, { status: 401 });
  }
  const result = await syncDrive();
  return Response.json(result, { status: result.ok ? 200 : (STATUS[result.error] ?? 500) });
}
