"use client";

import { useEffect } from "react";
import { Button, EmptyState } from "@/components/ui";
import { vi } from "@/content/vi";

/** Lỗi tải của một trang: giữ tiêu đề và trình đơn, cho thử lại. */
export function PageError({ title, error, retry }: { title: string; error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div role="alert" className="grid gap-4">
      <h1>{title}</h1>
      <EmptyState title={vi.common.loadError} description={vi.common.loadErrorHint}
        action={<Button onClick={() => retry()}>{vi.common.retry}</Button>} />
    </div>
  );
}
