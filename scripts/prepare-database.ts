// Đưa cơ sở dữ liệu về đúng phiên bản: migration và thêm kênh còn thiếu.
// Dùng chung cho Docker (container-start.ts) và Vercel (vercel-build.ts).

import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "../src/db/schema";
import { insertChannels } from "./seed-data";

export async function prepareDatabase(url: string) {
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    // Hai bản app khởi động cùng lúc thì xếp hàng; khoá tự nhả khi đóng kết nối.
    await sql`select pg_advisory_lock(72120263)`;
    const db = drizzle(sql, { schema });
    await migrate(db, { migrationsFolder: "./drizzle" });
    return { channelsAdded: await db.transaction((tx) => insertChannels(tx)) };
  } finally {
    await sql.end();
  }
}
