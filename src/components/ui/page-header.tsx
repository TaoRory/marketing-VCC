import type { ReactNode } from "react";

/** Đầu trang: tiêu đề màu thương hiệu, một dòng mô tả, thao tác ở bên phải. */
export function PageHeader({ title, description, children }: {
  title: ReactNode; description?: ReactNode; children?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="grid min-w-0 gap-1">
        <h1 className="wrap-anywhere">{title}</h1>
        {description && <p className="max-w-prose text-[0.8125rem] text-muted">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2 md:justify-end">{children}</div>}
    </header>
  );
}
