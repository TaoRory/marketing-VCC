"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ComponentProps } from "react";
import { AppShell } from "@/components/shell/app-shell";

/** Layout không render lại khi chuyển trang, nên đường dẫn hiện tại phải đọc ở client. */
export function AppFrame({ children, ...props }: Omit<ComponentProps<typeof AppShell>, "activePath" | "query">) {
  const path = usePathname();
  const params = useSearchParams();
  // Trang chi tiết bài thuộc về lịch đăng bài trong trình đơn.
  const activePath = path.startsWith("/posts/") ? "/plan" : path;
  const query = path === "/search" ? params.get("q") ?? "" : "";
  return <AppShell {...props} activePath={activePath} query={query}>{children}</AppShell>;
}
