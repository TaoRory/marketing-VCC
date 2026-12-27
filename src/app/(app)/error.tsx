"use client";

import { LoadError } from "@/components/dashboard/load-error";

// Nằm trong khung ứng dụng nên vẫn còn điều hướng khi một trang lỗi.
export default function AppError(props: { error: unknown; retry: () => void }) {
  return <LoadError {...props} />;
}
