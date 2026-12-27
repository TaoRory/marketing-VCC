"use client";

import { ListFilter } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Button, Input, Sheet } from "@/components/ui";
import { vi } from "@/content/vi";
import { buildQuery } from "./format";

type Params = Record<string, string | undefined>;

/** Bộ lọc nằm trên URL. Đổi lọc giữ trang cũ trên màn hình tới khi có kết quả mới. */
export function useUrlFilters(path: string, params: Params) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return {
    pending,
    set: (patch: Params) => start(() => router.replace(buildQuery(path, { ...params, ...patch }), { scroll: false })),
  };
}

/** Ô tìm kiếm, chờ ngừng gõ rồi mới tìm. */
export function SearchInput({ value, onSearch, id, label, className }: {
  value: string;
  onSearch: (value: string) => void;
  id: string;
  label: string;
  className?: string;
}) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  // Giá trị đổi từ bên ngoài (xóa bộ lọc, nút quay lại của trình duyệt).
  if (seen !== value) {
    setSeen(value);
    if (value !== text.trim()) setText(value);
  }
  const callback = useRef(onSearch);
  useEffect(() => { callback.current = onSearch; });
  useEffect(() => {
    const next = text.trim();
    if (next === value) return;
    const timer = setTimeout(() => callback.current(next), 350);
    return () => clearTimeout(timer);
  }, [text, value]);
  return (
    <Input id={id} type="search" aria-label={label} placeholder={label} maxLength={200} className={className}
      value={text} onChange={(e) => setText(e.target.value)} />
  );
}

/** Các ô lọc: một hàng từ 768px, trên điện thoại nằm trong Sheet. */
export function FilterFields({ children, active, onClear }: {
  children: (idPrefix: string) => ReactNode;
  /** Số bộ lọc đang bật. */
  active: number;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="hidden flex-wrap items-center gap-2 md:flex">
        {children("filter")}
        {active > 0 && <Button variant="ghost" onClick={onClear}>{vi.common.clearFilters}</Button>}
      </div>
      <Button variant="secondary" className="md:hidden" onClick={() => setOpen(true)}>
        <ListFilter size={18} aria-hidden />
        {vi.common.filter}{active > 0 && ` (${active})`}
      </Button>
      {open && (
        <Sheet open title={vi.common.filter} closeLabel={vi.common.close} onClose={() => setOpen(false)}
          footer={
            <>
              <Button variant="secondary" onClick={onClear} disabled={active === 0}>{vi.common.clearFilters}</Button>
              <Button onClick={() => setOpen(false)}>{vi.common.view}</Button>
            </>
          }>
          <div className="grid gap-4">{children("sheet-filter")}</div>
        </Sheet>
      )}
    </>
  );
}
