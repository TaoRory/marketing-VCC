import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { vi } from "@/content/vi";
import { addDays, weekStartOf } from "@/domain/week";
import { weekLabel } from "./format";

export type WeekNavProps = {
  /** Thứ Hai của tuần đang xem. */
  week: string;
  /** Tạo đường dẫn cho một tuần, giữ các bộ lọc khác. */
  hrefFor: (week: string) => string;
  className?: string;
};

const step = "ui-target inline-flex items-center justify-center rounded-ui border border-brand bg-surface text-brand hover:bg-brand-soft";

/** Bộ chọn tuần: trước, khoảng ngày, sau, Tuần này. Dùng được trong server component. */
export function WeekNav({ week, hrefFor, className = "" }: WeekNavProps) {
  const current = weekStartOf(new Date());
  return (
    <nav aria-label={vi.common.chooseWeek} className={`flex flex-wrap items-center gap-2 ${className}`}>
      <Link href={hrefFor(addDays(week, -7))} aria-label={vi.common.previousWeek} title={vi.common.previousWeek} className={step}>
        <ChevronLeft size={18} aria-hidden />
      </Link>
      <span className="min-w-36 text-center font-semibold whitespace-nowrap">{weekLabel(week)}</span>
      <Link href={hrefFor(addDays(week, 7))} aria-label={vi.common.nextWeek} title={vi.common.nextWeek} className={step}>
        <ChevronRight size={18} aria-hidden />
      </Link>
      {week !== current && (
        <Link href={hrefFor(current)} className={`${step} px-3 font-semibold`}>{vi.common.thisWeek}</Link>
      )}
    </nav>
  );
}
