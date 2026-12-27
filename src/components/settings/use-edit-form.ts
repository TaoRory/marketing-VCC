"use client";

import { useState } from "react";

/**
 * Form sửa một mục mà người khác cũng có thể đang sửa.
 * `base` là giá trị người dùng đã thấy, gửi kèm khi lưu. Khi máy chủ báo conflict, gọi `awaitLatest()` rồi tải lại:
 * trường chưa đụng tới nhận giá trị mới, trường đang sửa giữ nguyên, `overlaps` là các trường cả hai bên cùng đổi.
 * `latest` phải giữ nguyên tham chiếu giữa các lần vẽ (useMemo) và đổi khi có dữ liệu mới.
 */
export function useEditForm<F extends object>(latest: F) {
  const [base, setBase] = useState(latest);
  const [f, setF] = useState(latest);
  const [stale, setStale] = useState<F | null>(null);
  const [overlaps, setOverlaps] = useState<(keyof F)[]>([]);
  const keys = Object.keys(latest) as (keyof F)[];
  const changed = keys.filter(key => f[key] !== base[key]);

  if (stale && latest !== stale) {
    setStale(null);
    setBase(latest);
    setF({ ...latest, ...Object.fromEntries(changed.map(key => [key, f[key]])) });
    setOverlaps(changed.filter(key => latest[key] !== base[key] && latest[key] !== f[key]));
  }
  return {
    f, base, changed, overlaps,
    set: (patch: Partial<F>) => setF(old => ({ ...old, ...patch })),
    awaitLatest: () => { setOverlaps([]); setStale(latest); },
  };
}

/** Chỉ lấy các trường được nêu tên. */
export const pick = <T extends object, K extends keyof T>(source: T, keys: K[]) =>
  Object.fromEntries(keys.map(key => [key, source[key]])) as Pick<T, K>;
