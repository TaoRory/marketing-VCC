// Chỉ dùng trong test. Import file này TRƯỚC "@/db" để không bao giờ chạm vào DB dev.
import { readFileSync } from "node:fs";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach } from "vitest";

const SERVER = "postgres://vcc:vcc@localhost:5436";
const NAME = "vcc_mkt_test_b";
process.env.DATABASE_URL = `${SERVER}/${NAME}`;

/** Tạo DB test, chạy migration trong ./drizzle, dọn bảng trước mỗi test. Các file test xếp hàng dùng chung DB. */
export function withTestDb() {
  let lock: ReturnType<typeof postgres>;
  let sql: ReturnType<typeof postgres>;
  beforeAll(async () => {
    lock = postgres(`${SERVER}/postgres`, { max: 1 });
    await lock`select pg_advisory_lock(72120262)`;
    if (!(await lock`select 1 from pg_database where datname = ${NAME}`).length) await lock.unsafe(`create database ${NAME}`);
    sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
    await sql.unsafe("drop schema public cascade; create schema public");
    const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as { entries: { tag: string }[] };
    for (const { tag } of journal.entries) await sql.unsafe(readFileSync(`drizzle/${tag}.sql`, "utf8"));
  }, 60_000);
  beforeEach(async () => {
    const tables = await sql<{ t: string }[]>`select quote_ident(tablename) as t from pg_tables where schemaname = 'public'`;
    await sql.unsafe(`truncate ${tables.map((r) => r.t).join(",")} cascade`);
  });
  afterAll(async () => {
    await sql?.end();
    await lock?.end();
  });
}
