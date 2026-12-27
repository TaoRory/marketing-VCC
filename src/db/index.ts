import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const g = globalThis as unknown as { __sql?: ReturnType<typeof postgres> };
// Giữ một kết nối chung khi dev nạp lại module.
// Trên Vercel có nhiều bản chạy song song sau pooler: mỗi bản giữ ít kết nối, nhả sớm và không dùng prepared statement.
const options = process.env.VERCEL ? { max: 5, idle_timeout: 20, prepare: false } : { max: 10 };
const sql = g.__sql ?? postgres(process.env.DATABASE_URL!, options);
if (process.env.NODE_ENV !== "production") g.__sql = sql;

export const db = drizzle(sql, { schema });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export { schema };
