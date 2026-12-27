// Kế hoạch nội dung cả năm: chủ đề theo quý, tháng và tuần. Bài đăng cụ thể vẫn nằm ở bảng post.
// Nội dung là tài liệu nội bộ, nạp từ content/year-plan-*.json (không đưa lên kho mã).

import { z } from "zod";
import { MAX_YEAR, MIN_YEAR, isWeekStart } from "./week";
import { PILLARS } from "./types";

const text = z.string().trim().min(1).max(500);
const topic = z.strictObject({ title: text, angle: text, pillar: z.enum(PILLARS) });

export const yearPlanSchema = z
  .strictObject({
    year: z.int().min(MIN_YEAR).max(MAX_YEAR),
    channels: z.array(z.strictObject({ id: text, role: text, rhythm: text })).min(1),
    quarters: z.array(z.strictObject({
      quarter: z.int().min(1).max(4),
      theme: text,
      goal: text,
      /** Theo id kênh. */
      topics: z.record(z.string(), z.array(text).min(1)),
      milestones: z.array(z.strictObject({ when: text, what: text, unconfirmed: z.boolean().optional() })),
    })),
    months: z.array(z.strictObject({
      month: z.int().min(1).max(12),
      theme: text,
      goal: text,
      /** Theo id kênh. */
      topics: z.record(z.string(), z.array(topic).min(1)),
    })),
    /** Các tuần đã có chủ đề; bài của tuần lấy từ lịch đăng. */
    weeks: z.array(z.strictObject({ start: z.string().refine(isWeekStart, "phải là một ngày thứ Hai"), theme: text })),
  })
  .superRefine((plan, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    const inOrder = (values: number[], count: number) => values.length === count && values.every((v, i) => v === i + 1);
    if (!inOrder(plan.quarters.map((q) => q.quarter), 4)) issue("quarters: cần đủ 4 quý, xếp từ 1 đến 4");
    if (!inOrder(plan.months.map((m) => m.month), 12)) issue("months: cần đủ 12 tháng, xếp từ 1 đến 12");
    if (plan.weeks.some((w, i) => i > 0 && w.start <= plan.weeks[i - 1].start)) issue("weeks: phải xếp theo ngày, không trùng");
    const ids = plan.channels.map((c) => c.id).sort().join();
    for (const [label, topics] of [
      ...plan.quarters.map((q) => [`quý ${q.quarter}`, q.topics] as const),
      ...plan.months.map((m) => [`tháng ${m.month}`, m.topics] as const),
    ]) {
      if (Object.keys(topics).sort().join() !== ids) issue(`${label}: topics phải có đúng các kênh ${ids}`);
    }
  });

export type YearPlan = z.infer<typeof yearPlanSchema>;
