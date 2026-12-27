// Chủ đề cả năm. Chỉ đọc: nội dung được nạp bằng `pnpm db:seed`.

import { desc } from "drizzle-orm";
import { db, schema } from "../db";
import type { YearPlan } from "../domain/year-plan";

/** Kế hoạch của năm mới nhất, hoặc null khi chưa nạp. */
export async function getYearPlan(): Promise<YearPlan | null> {
  const [row] = await db.select().from(schema.yearPlan).orderBy(desc(schema.yearPlan.year)).limit(1);
  return row?.content ?? null;
}
