import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

export type StatCardProps = {
  label: string;
  value: ReactNode;
  /** Một dòng giải thích dưới con số. */
  hint: ReactNode;
  icon: LucideIcon;
  /** Danh sách ứng với con số. Có href thì cả thẻ là liên kết. */
  href?: string;
  alarm?: boolean;
  className?: string;
};

export function StatCard({ label, value, hint, icon: Icon, href, alarm, className = "" }: StatCardProps) {
  const body = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-[0.8125rem]/5 font-medium">{label}</span>
        <Icon size={18} className="no-print shrink-0 text-muted" aria-hidden />
      </span>
      <span className={`text-stat font-bold ${alarm ? "text-danger" : ""}`}>{value}</span>
      <span className="text-meta text-muted">{hint}</span>
    </>
  );
  const box = `ui-card grid min-w-0 content-start gap-1 p-4 md:p-5 ${className}`;
  return href
    ? <Link href={href} className={`${box} hover:border-brand`}>{body}</Link>
    : <div className={box}>{body}</div>;
}
