import { and, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Result } from "@/domain/types";
import { type DriveFile, type DriveSource, assetKind, getDriveSource } from "./source";

const { driveSyncRun, mediaAsset } = schema;

export type SyncCounts = { added: number; updated: number; missing: number };

const LOCK_KEY = 7_212_026; // số bất kỳ, chỉ cần riêng cho việc này
// Vercel cắt mỗi lượt ở 300 giây: dừng sớm hơn để kịp ghi lại lỗi thay vì bị ngắt giữa chừng.
const LIST_TIMEOUT_MS = process.env.VERCEL ? 4 * 60_000 : 10 * 60_000;
/** Lượt chạy quá lâu được coi là đã chết. Phải dài hơn LIST_TIMEOUT_MS. */
const STALE_MS = 15 * 60_000;
const CHUNK = 500;

function* chunks<T>(items: T[]) {
  for (let i = 0; i < items.length; i += CHUNK) yield items.slice(i, i + CHUNK);
}

/**
 * Giành lượt chạy: dòng drive_sync_run chưa kết thúc chính là khoá. Khoá advisory chỉ giữ trong
 * transaction ngắn này, nên không treo transaction suốt lúc đọc Drive và vẫn chạy được sau pooler.
 */
function claimRun(): Promise<string | null> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${LOCK_KEY})`);
    await tx
      .update(driveSyncRun)
      .set({ finishedAt: new Date(), ok: false, error: "Bị ngắt giữa chừng" })
      .where(and(isNull(driveSyncRun.finishedAt), lt(driveSyncRun.startedAt, new Date(Date.now() - STALE_MS))));
    const running = await tx.select({ id: driveSyncRun.id }).from(driveSyncRun).where(isNull(driveSyncRun.finishedAt)).limit(1);
    if (running.length) return null;
    const [run] = await tx.insert(driveSyncRun).values({ startedAt: new Date() }).returning({ id: driveSyncRun.id });
    return run.id;
  });
}

const sameTime = (a: Date | null, b: Date | null) => (a?.getTime() ?? null) === (b?.getTime() ?? null);

/** Ghi toàn bộ kết quả trong một transaction: hoặc đủ, hoặc không đổi gì. */
function applyListing(runId: string, files: DriveFile[]): Promise<SyncCounts> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const existing = new Map((await tx.select().from(mediaAsset)).map((a) => [a.driveFileId, a]));
    const counts: SyncCounts = { added: 0, updated: 0, missing: 0 };

    const rows = files.map((f) => ({
      driveFileId: f.id,
      name: f.name,
      mimeType: f.mimeType,
      kind: assetKind(f.mimeType),
      sizeBytes: f.sizeBytes,
      folderPath: f.folderPath,
      webViewLink: f.webViewLink,
      driveCreatedAt: f.createdAt,
      driveModifiedAt: f.modifiedAt,
      missingAt: null,
      syncedAt: now,
    }));
    for (const row of rows) {
      const old = existing.get(row.driveFileId);
      if (!old) counts.added++;
      else if (
        old.missingAt ||
        old.name !== row.name ||
        old.mimeType !== row.mimeType ||
        old.kind !== row.kind ||
        old.sizeBytes !== row.sizeBytes ||
        old.folderPath !== row.folderPath ||
        old.webViewLink !== row.webViewLink ||
        !sameTime(old.driveModifiedAt, row.driveModifiedAt)
      )
        counts.updated++;
      existing.delete(row.driveFileId);
    }
    for (const part of chunks(rows)) {
      await tx
        .insert(mediaAsset)
        .values(part)
        .onConflictDoUpdate({
          target: mediaAsset.driveFileId,
          set: {
            name: sql`excluded.name`,
            mimeType: sql`excluded.mime_type`,
            kind: sql`excluded.kind`,
            sizeBytes: sql`excluded.size_bytes`,
            folderPath: sql`excluded.folder_path`,
            webViewLink: sql`excluded.web_view_link`,
            driveCreatedAt: sql`excluded.drive_created_at`,
            driveModifiedAt: sql`excluded.drive_modified_at`,
            missingAt: null,
            syncedAt: now,
          },
        });
    }

    // Còn lại trong `existing` là những file không thấy trên Drive nữa.
    const gone = [...existing.values()].filter((a) => !a.missingAt).map((a) => a.id);
    for (const part of chunks(gone)) await tx.update(mediaAsset).set({ missingAt: now }).where(inArray(mediaAsset.id, part));
    counts.missing = gone.length;

    // Lượt này đã bị coi là chết và lượt khác đã thay: bỏ hết, không ghi đè kết quả mới hơn.
    const closed = await tx
      .update(driveSyncRun)
      .set({ ...counts, ok: true, finishedAt: new Date() })
      .where(and(eq(driveSyncRun.id, runId), isNull(driveSyncRun.finishedAt)))
      .returning({ id: driveSyncRun.id });
    if (!closed.length) throw new Error("Lượt đồng bộ đã bị thay thế");
    return counts;
  });
}

/**
 * File được chuyển thư mục đúng lúc đang đọc có thể lọt khỏi danh sách. Vì vậy chỉ khi có file sắp bị
 * đánh dấu mất mới đọc thêm một lần, và chỉ file vắng mặt ở cả hai lần mới bị coi là mất.
 */
async function listConfirmed(drive: DriveSource, signal: AbortSignal): Promise<DriveFile[]> {
  const first = new Map((await drive.list(signal)).map((f) => [f.id, f]));
  const known = await db.select({ id: mediaAsset.driveFileId }).from(mediaAsset).where(isNull(mediaAsset.missingAt));
  if (known.every(({ id }) => first.has(id))) return [...first.values()];
  for (const file of await drive.list(signal)) first.set(file.id, file);
  return [...first.values()];
}

/** Đọc Drive và cập nhật danh mục. `conflict` = đang có lượt khác chạy. */
export async function syncDrive(source?: DriveSource): Promise<Result<SyncCounts>> {
  const drive = source ?? (await getDriveSource());
  if (!drive) return { ok: false, error: "drive_not_configured" };
  const runId = await claimRun();
  if (!runId) return { ok: false, error: "conflict" };
  try {
    const files = await listConfirmed(drive, AbortSignal.timeout(LIST_TIMEOUT_MS));
    return { ok: true, data: await applyListing(runId, files) };
  } catch (error) {
    console.error("Đồng bộ Drive thất bại:", error);
    const message = (error instanceof Error ? error.message : String(error)).slice(0, 500);
    await db
      .update(driveSyncRun)
      .set({ ok: false, finishedAt: new Date(), error: message })
      .where(and(eq(driveSyncRun.id, runId), isNull(driveSyncRun.finishedAt)));
    return { ok: false, error: "drive_failed" };
  }
}

/** Lượt gần nhất; finishedAt null nghĩa là đang chạy. */
export async function lastSync() {
  const [run] = await db.select().from(driveSyncRun).orderBy(desc(driveSyncRun.startedAt)).limit(1);
  if (!run) return null;
  const { startedAt, finishedAt, ok, added, updated, missing, error } = run;
  return { startedAt, finishedAt, ok, added, updated, missing, error };
}
