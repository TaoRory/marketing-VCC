import { vi } from "@/content/vi";
import type { TargetPeriod } from "@/domain/types";

export const percent = (n: number | null) => (n === null ? "—" : `${Math.round(n * 100)}%`);
export const targetRange = (min: number, max: number) => (min === max ? `${min}` : `${min}–${max}`);

/** Kỳ tính mục tiêu của tuần: tháng hoặc quý chứa ngày thứ Hai, giống targetWindow trong domain/metrics.ts. */
export function periodLabel(period: TargetPeriod, weekStart: string): string {
  const year = weekStart.slice(0, 4);
  const month = Number(weekStart.slice(5, 7));
  if (period === "month") return vi.dashboard.period.month(month, year);
  if (period === "quarter") return vi.dashboard.period.quarter(Math.ceil(month / 3), year);
  return vi.dashboard.period.week;
}
