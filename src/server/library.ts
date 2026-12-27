import { type SQL, and, asc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { AssetKind, AssetView } from "@/domain/types";
import { env } from "@/lib/env";
import { syncDrive as runSync } from "./drive/sync";

export { syncDriveAction } from "./drive/actions";
export { lastSync } from "./drive/sync";
export const syncDrive = () => runSync();

const { mediaAsset } = schema;

const DEFAULT_PAGE_SIZE = 48;
const MAX_PAGE_SIZE = 200;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (value: string) => UUID.test(value);

// Viết tên bảng tường minh: trong select một bảng, drizzle bỏ tên bảng nên truy vấn con sẽ hiểu nhầm cột.
const usedCount = sql<number>`(
  select count(*)::int from post_media pm join post p on p.id = pm.post_id
  where pm.asset_id = "media_asset"."id" and p.status <> 'cancelled'
)`;

const assetColumns = {
  id: mediaAsset.id,
  name: mediaAsset.name,
  kind: mediaAsset.kind,
  mimeType: mediaAsset.mimeType,
  sizeBytes: mediaAsset.sizeBytes,
  folderPath: mediaAsset.folderPath,
  webViewLink: mediaAsset.webViewLink,
  driveModifiedAt: mediaAsset.driveModifiedAt,
  missingAt: mediaAsset.missingAt,
  usedCount,
};

const toView = ({ missingAt, ...row }: Omit<AssetView, "missing"> & { missingAt: Date | null }): AssetView => ({
  ...row,
  missing: missingAt !== null,
});

/** Bỏ dấu và chữ hoa, để "hoi thao" tìm thấy "Hội Thảo" (kể cả tên file từ máy Mac, dấu bị tách rời). */
const fold = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[Đđ]/g, "d").toLowerCase();
const foldedName = sql`lower(translate(regexp_replace(normalize("media_asset"."name" || ' ' || "media_asset"."folder_path", NFD), '[\\u0300-\\u036f]', '', 'g'), 'Đđ', 'dd'))`;

export async function listAssets(
  f: {
    q?: string;
    kind?: AssetKind;
    /** Gồm cả thư mục con. */
    folder?: string;
    usage?: "unused" | "used";
    /** Bỏ trống = cả hai. */
    missing?: boolean;
    page?: number;
    pageSize?: number;
  } = {},
): Promise<{ items: AssetView[]; total: number; folders: string[] }> {
  const where: (SQL | undefined)[] = [
    f.kind && eq(mediaAsset.kind, f.kind),
    f.folder ? sql`(${mediaAsset.folderPath} = ${f.folder} or starts_with(${mediaAsset.folderPath}, ${`${f.folder}/`}))` : undefined,
    f.usage && (f.usage === "used" ? sql`${usedCount} > 0` : sql`${usedCount} = 0`),
    f.missing === undefined ? undefined : f.missing ? isNotNull(mediaAsset.missingAt) : isNull(mediaAsset.missingAt),
    // strpos so khớp nguyên văn, nên % và _ người dùng gõ không phải ký tự đại diện.
    ...fold(f.q ?? "").split(/\s+/).filter(Boolean).map((word) => sql`strpos(${foldedName}, ${word}) > 0`),
  ];
  const condition = and(...where);
  const pageSize = Math.min(Math.max(Math.trunc(f.pageSize || DEFAULT_PAGE_SIZE), 1), MAX_PAGE_SIZE);
  const page = Math.max(Math.trunc(f.page || 1), 1);

  const [rows, total, folderRows] = await Promise.all([
    db
      .select(assetColumns)
      .from(mediaAsset)
      .where(condition)
      .orderBy(sql`${mediaAsset.driveModifiedAt} desc nulls last`, asc(mediaAsset.name), asc(mediaAsset.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db.$count(mediaAsset, condition),
    db
      .selectDistinct({ path: mediaAsset.folderPath })
      .from(mediaAsset)
      .where(and(isNull(mediaAsset.missingAt), ne(mediaAsset.folderPath, ""))),
  ]);

  // Thêm thư mục cha chỉ chứa thư mục con, để lọc được cả nhánh.
  const folders = new Set<string>();
  for (const { path } of folderRows) {
    const parts = path.split("/");
    parts.forEach((_, i) => folders.add(parts.slice(0, i + 1).join("/")));
  }
  return {
    items: rows.map(toView),
    total,
    folders: [...folders].sort((a, b) => a.localeCompare(b, "vi", { numeric: true })),
  };
}

/** Giữ đúng thứ tự `ids`; id không tồn tại thì bỏ qua. */
export async function getAssetsByIds(ids: string[]): Promise<AssetView[]> {
  const valid = [...new Set(ids.filter(isUuid).map((id) => id.toLowerCase()))];
  if (!valid.length) return [];
  const rows = await db.select(assetColumns).from(mediaAsset).where(inArray(mediaAsset.id, valid));
  const byId = new Map(rows.map((r) => [r.id, toView(r)]));
  return valid.flatMap((id) => byId.get(id) ?? []);
}

export function driveFolderUrl(): string | null {
  const id = env("DRIVE_ROOT_FOLDER_ID").DRIVE_ROOT_FOLDER_ID;
  return id ? `https://drive.google.com/drive/folders/${encodeURIComponent(id)}` : null;
}
