"use client";

import { usePathname, useSearchParams } from "next/navigation";

/** Bộ lọc chỉ chạy ở trình duyệt nhưng ghi vào URL, để quay lại từ trang chi tiết vẫn còn. */
export function useUrlParams() {
  const path = usePathname();
  const params = useSearchParams();
  const query = params.toString();
  return {
    get: (key: string) => params.get(key) ?? "",
    set: (patch: Record<string, string>) => {
      const next = new URLSearchParams(query);
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      window.history.replaceState(null, "", next.size ? `${path}?${next}` : path);
    },
    here: query ? `${path}?${query}` : path,
  };
}
