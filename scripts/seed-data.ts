// Dữ liệu ban đầu dùng chung cho `pnpm db:seed` và lúc container khởi động. Chỉ thêm, không bao giờ sửa hay xoá,
// trừ chủ đề cả năm: file trong content/ là bản gốc nên nạp lại sẽ thay bản cũ.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { z } from "zod";
import * as schema from "../src/db/schema";
import { LANGUAGES, PILLARS, PRODUCTS } from "../src/domain/types";
import { fromVn, isHhmm, isYmd } from "../src/domain/week";
import { yearPlanSchema } from "../src/domain/year-plan";

type Database = PostgresJsDatabase<typeof schema>;
type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];
type ChannelSeed = typeof schema.channel.$inferInsert;

export const CHANNELS: ChannelSeed[] = [
  // Kênh đang đăng.
  {
    id: "facebook-vietcham",
    name: "Facebook VietCham",
    kind: "facebook",
    language: "vi",
    product: "both",
    url: "https://www.facebook.com/VietnamChamberofCommerce",
    targetMin: 3,
    targetMax: 3,
    targetPeriod: "week",
  },
  {
    id: "facebook-mocongty",
    name: "Facebook Mở công ty Singapore",
    kind: "facebook",
    language: "vi",
    product: "singapore",
    url: "https://web.facebook.com/MoCongTySingapore",
    targetMin: 3,
    targetMax: 3,
    targetPeriod: "week",
  },
  {
    id: "linkedin-page",
    name: "LinkedIn VietCham",
    kind: "linkedin",
    language: "en",
    product: "vietnam",
    url: "https://www.linkedin.com/company/vietcham-singapore",
    targetMin: 3,
    targetMax: 3,
    targetPeriod: "week",
  },
  {
    id: "linkedin-profile",
    name: "LinkedIn profile VietCham",
    kind: "linkedin",
    language: "vi",
    product: "singapore",
    url: "https://www.linkedin.com/in/vietchamsingapore",
    targetPeriod: "none",
  },
  {
    id: "tiktok",
    name: "TikTok VietCham",
    kind: "tiktok",
    language: "vi",
    product: "singapore",
    active: false,
    targetPeriod: "none",
  },
  // Kênh chưa dùng: để tắt, quản lý bật lại trong Cài đặt khi cần.
  {
    id: "website-vn",
    name: "vietcham.vn",
    kind: "website",
    language: "vi",
    product: "singapore",
    active: false,
    url: "https://www.vietcham.vn/",
    targetMin: 3,
    targetMax: 4,
    targetPeriod: "month",
  },
  {
    id: "website-sg",
    name: "vietcham.org.sg",
    kind: "website",
    language: "en",
    product: "vietnam",
    active: false,
    url: "https://www.vietcham.org.sg/",
    targetMin: 3,
    targetMax: 4,
    targetPeriod: "month",
  },
  {
    id: "facebook-group",
    name: "Nhóm Facebook cộng đồng",
    kind: "facebook",
    language: "vi",
    product: "singapore",
    active: false,
    targetPeriod: "none",
  },
  {
    id: "zalo-oa",
    name: "Zalo OA",
    kind: "zalo",
    language: "vi",
    product: "singapore",
    active: false,
    targetPeriod: "none",
  },
  {
    id: "youtube",
    name: "YouTube / Webinar",
    kind: "youtube",
    language: "vi",
    product: "both",
    active: false,
    targetMin: 1,
    targetMax: 2,
    targetPeriod: "month",
  },
  {
    id: "email",
    name: "Email nuôi lead",
    kind: "email",
    language: "vi",
    product: "both",
    active: false,
    targetPeriod: "none",
  },
  {
    id: "press",
    name: "PR báo chí",
    kind: "press",
    language: "vi",
    product: "both",
    active: false,
    targetMin: 2,
    targetMax: 2,
    targetPeriod: "quarter",
  },
].map((c, i) => ({ targetMin: 0, targetMax: 0, url: null, note: null, active: true, ...c, sortOrder: (i + 1) * 10 }) as ChannelSeed);

const planRowSchema = z.object({
  key: z.string().trim().min(1).max(200),
  date: z.string().refine(isYmd, "phải là ngày yyyy-MM-dd có thật"),
  time: z.string().refine(isHhmm, "phải là giờ HH:mm"),
  channel: z.string().min(1),
  title: z.string().trim().min(1).max(300),
  brief: z.string().max(5000).nullish(),
  pillar: z.enum(PILLARS),
  product: z.enum(PRODUCTS),
  language: z.enum(LANGUAGES),
});
const planSchema = z.object({ posts: z.array(z.unknown()) });
type PlanRow = z.infer<typeof planRowSchema>;

/** Kiểm tra toàn bộ file; trả danh sách dòng hợp lệ hoặc danh sách lỗi dễ đọc (không nạp gì khi có lỗi). */
function validatePlan(raw: unknown, channelIds: Set<string>): { rows: PlanRow[]; errors: string[] } {
  const top = planSchema.safeParse(raw);
  if (!top.success) return { rows: [], errors: ['File phải có dạng { "posts": [ ... ] }.'] };
  const rows: PlanRow[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  top.data.posts.forEach((item, i) => {
    const n = i + 1;
    const key = (item as { key?: unknown })?.key;
    const label = `Dòng ${n}${typeof key === "string" && key ? ` (key "${key}")` : ""}`;
    const r = planRowSchema.safeParse(item);
    const rowErrors = r.success
      ? []
      : r.error.issues.map((iss) => `${iss.path.join(".") || "(dòng)"}: ${iss.message}`);
    const ch = (item as { channel?: unknown })?.channel;
    if (typeof ch === "string" && ch && !channelIds.has(ch)) rowErrors.push(`channel: không có kênh "${ch}"`);
    if (typeof key === "string" && key.trim()) {
      const prev = seen.get(key.trim());
      if (prev !== undefined) rowErrors.push(`key: trùng với dòng ${prev}`);
      else seen.set(key.trim(), n);
    }
    if (rowErrors.length || !r.success) errors.push(`${label}: ${rowErrors.join("; ")}`);
    else rows.push(r.data);
  });
  return { rows, errors };
}

const PLAN_FILE = "content/plan-q1-2027.json";

const YEAR_PLAN_FILE = "content/year-plan-2027.json";

/** Bài đã lên lịch, hoặc null khi không có file. */
export const readPlan = () => readJson(PLAN_FILE);
/** Chủ đề cả năm, hoặc null khi không có file. */
export const readYearPlan = () => readJson(YEAR_PLAN_FILE);

function readJson(file: string): unknown {
  const planPath = path.resolve(process.cwd(), file);
  if (!existsSync(planPath)) return null;
  try {
    return JSON.parse(readFileSync(planPath, "utf8"));
  } catch (e) {
    throw new Error(`Không đọc được ${planPath}: ${(e as Error).message}`);
  }
}

/** Thêm kênh chưa có; kênh đã có giữ nguyên những gì admin đã sửa. Trả về số kênh thêm mới. */
export async function insertChannels(tx: Tx): Promise<number> {
  const added = await tx
    .insert(schema.channel)
    .values(CHANNELS)
    .onConflictDoNothing({ target: schema.channel.id })
    .returning({ id: schema.channel.id });
  return added.length;
}

/** Thêm bài theo importKey, bài đã nạp thì bỏ qua. File có dòng lỗi thì ném lỗi và không nạp gì. */
export async function insertPlan(tx: Tx, planRaw: unknown): Promise<{ rows: number; added: number }> {
  let postsAdded = 0;
  const allChannels = await tx.select({ id: schema.channel.id }).from(schema.channel);
  const { rows, errors } = validatePlan(planRaw, new Set(allChannels.map((c) => c.id)));
  if (errors.length) {
    throw new Error(`${PLAN_FILE} có ${errors.length} dòng lỗi, chưa nạp gì:\n  - ${errors.join("\n  - ")}`);
  }
  const now = new Date();
  for (const r of rows) {
    const inserted = await tx
      .insert(schema.post)
      .values({
        importKey: r.key,
        title: r.title,
        brief: r.brief?.trim() ? r.brief : null,
        channelId: r.channel,
        pillar: r.pillar,
        product: r.product,
        language: r.language,
        status: "planned",
        scheduledAt: fromVn(r.date, r.time),
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoNothing({ target: schema.post.importKey })
      .returning({ id: schema.post.id });
    if (inserted[0]) {
      postsAdded++;
      await tx.insert(schema.postEvent).values({
        postId: inserted[0].id,
        actorId: null,
        type: "created",
        toStatus: "planned",
        note: `import:${r.key}`,
        at: now,
      });
    }
  }
  return { rows: rows.length, added: postsAdded };
}

/** Thay chủ đề của năm bằng nội dung file. File sai thì ném lỗi và không đổi gì. */
export async function saveYearPlan(tx: Tx, raw: unknown): Promise<number> {
  const parsed = yearPlanSchema.safeParse(raw);
  if (!parsed.success) {
    const errors = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new Error(`${YEAR_PLAN_FILE} có ${errors.length} lỗi, chưa nạp gì:\n  - ${errors.join("\n  - ")}`);
  }
  const content = parsed.data;
  const updatedAt = new Date();
  await tx.insert(schema.yearPlan).values({ year: content.year, content, updatedAt })
    .onConflictDoUpdate({ target: schema.yearPlan.year, set: { content, updatedAt } });
  return content.year;
}
