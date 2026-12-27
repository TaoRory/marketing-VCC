import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export type CardProps = {
  /** id của tiêu đề, cũng là đích của liên kết #id. */
  id: string;
  title: ReactNode;
  icon?: LucideIcon;
  description?: ReactNode;
  /** Nhãn hoặc nút ở góc phải. */
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
};

/** Thẻ nội dung: biểu tượng và tiêu đề bên trái, nhãn hoặc nút bên phải. Không đặt thẻ trong thẻ. */
export function Card({ id, title, icon: Icon, description, aside, children, className = "" }: CardProps) {
  return (
    <section aria-labelledby={id} className={`ui-card grid min-w-0 content-start gap-4 p-4 md:p-6 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h2 id={id} className="flex items-center gap-2">
            {Icon && <Icon size={18} className="no-print shrink-0 text-muted" aria-hidden />}
            <span className="min-w-0">{title}</span>
          </h2>
          {description && <p className="mt-1 text-meta text-muted">{description}</p>}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}
