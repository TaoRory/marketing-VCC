// Nạp dữ liệu ban đầu. Chạy lại bao nhiêu lần cũng được, không bao giờ xoá gì:
// - kênh: chỉ thêm kênh chưa có (không ghi đè mục tiêu, tên, ghi chú mà admin đã sửa);
// - thành viên trong ADMIN_EMAILS: thêm nếu chưa có, có rồi thì đảm bảo vai trò admin;
// - content/plan-q1-2027.json (nếu có): thêm bài theo importKey, bài đã nạp thì bỏ qua;
// - content/year-plan-2027.json (nếu có): thay chủ đề cả năm bằng nội dung file.
// Chạy: pnpm db:seed

import "dotenv/config";
import { drizzle } from "drizzle-orm/postgres-js";
import { inArray } from "drizzle-orm";
import postgres from "postgres";
import { z } from "zod";
import * as schema from "../src/db/schema";
import { CHANNELS, insertChannels, insertPlan, readPlan, readYearPlan, saveYearPlan } from "./seed-data";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Thiếu DATABASE_URL trong .env");
  const client = postgres(url, { max: 1 });
  const db = drizzle(client, { schema });
  try {
    // Đọc và kiểm tra file kế hoạch trước, để lỗi dữ liệu không để lại nạp dở.
    const planRaw = readPlan();
    const yearRaw = readYearPlan();

    const summary = await db.transaction(async (tx) => {
      const channelsAdded = await insertChannels(tx);

      const adminEmails = [
        ...new Set(
          (process.env.ADMIN_EMAILS ?? "")
            .split(",")
            .map((s) => s.trim().toLowerCase())
            .filter(Boolean),
        ),
      ];
      const badEmails = adminEmails.filter((e) => !z.email().safeParse(e).success);
      if (badEmails.length) throw new Error(`ADMIN_EMAILS có email sai: ${badEmails.join(", ")}`);
      let adminsAdded = 0;
      for (const email of adminEmails) {
        const before = await tx.select({ id: schema.member.id }).from(schema.member).where(inArray(schema.member.email, [email]));
        await tx
          .insert(schema.member)
          .values({ email, name: email.split("@")[0], role: "admin", active: true })
          .onConflictDoUpdate({ target: schema.member.email, set: { role: "admin" } });
        if (before.length === 0) adminsAdded++;
      }

      const plan = planRaw === null ? null : await insertPlan(tx, planRaw);
      const year = yearRaw === null ? null : await saveYearPlan(tx, yearRaw);
      return { channelsAdded, adminsAdded, adminEmails: adminEmails.length, plan, year };
    });

    console.log(`Kênh: thêm ${summary.channelsAdded}/${CHANNELS.length} (kênh đã có giữ nguyên).`);
    console.log(`Admin từ ADMIN_EMAILS: ${summary.adminEmails} email, thêm mới ${summary.adminsAdded}.`);
    if (summary.plan) console.log(`Kế hoạch: ${summary.plan.rows} dòng, thêm mới ${summary.plan.added} bài (bài đã nạp bỏ qua).`);
    else console.log("Kế hoạch: không có content/plan-q1-2027.json, bỏ qua.");
    if (summary.year) console.log(`Chủ đề cả năm: đã nạp năm ${summary.year}.`);
  } finally {
    await client.end();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
