import { withTestDb } from "@/server/drive/test-db";
import { eq, sql } from "drizzle-orm";
import { expect, it } from "vitest";
import { db, schema } from "@/db";
import { prepareDatabase } from "../../scripts/container-start";
import { CHANNELS, insertPlan } from "../../scripts/seed-data";

withTestDb();

it("DB trống: đủ kênh; chạy lại không thêm và không ghi đè; nạp kế hoạch hai lần không trùng bài", async () => {
  await db.execute(sql`drop schema public cascade`);
  await db.execute(sql`create schema public`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  const run = () => prepareDatabase(process.env.DATABASE_URL!);
  const row = { date: "2027-01-04", time: "09:00", pillar: "guide", product: "both", language: "vi", title: "Bài mẫu" };
  const plan = { posts: [{ ...row, key: "mau-1", channel: "facebook-vietcham" }, { ...row, key: "mau-2", channel: "linkedin-page" }] };
  try {
    // Hai bản khởi động cùng lúc.
    const both = await Promise.all([run(), run()]);
    expect(both.map((r) => r.channelsAdded).sort()).toEqual([0, CHANNELS.length].sort());
    expect(CHANNELS.filter((c) => c.active).map((c) => c.id)).toEqual(["facebook-vietcham", "facebook-mocongty", "linkedin-page", "linkedin-profile"]);
    expect([await db.$count(schema.channel), await db.$count(schema.post)]).toEqual([CHANNELS.length, 0]);

    await db.update(schema.channel).set({ name: "Tên mới" }).where(eq(schema.channel.id, "press"));
    expect(await run()).toEqual({ channelsAdded: 0 });
    expect(await db.transaction((tx) => insertPlan(tx, plan))).toEqual({ rows: 2, added: 2 });
    expect(await db.transaction((tx) => insertPlan(tx, plan))).toEqual({ rows: 2, added: 0 });
    expect(await db.$count(schema.post)).toBe(2);
    const bad = { posts: [...plan.posts, { ...row, key: "sai", channel: "khong-co" }] };
    await expect(db.transaction((tx) => insertPlan(tx, bad))).rejects.toThrow("khong-co");
    const [press] = await db.select().from(schema.channel).where(eq(schema.channel.id, "press"));
    expect(press.name).toBe("Tên mới");
  } finally {
    await db.execute(sql`drop schema if exists drizzle cascade`);
  }
});
