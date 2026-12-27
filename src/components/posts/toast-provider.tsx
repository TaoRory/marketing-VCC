"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Toast, type ToastProps } from "@/components/ui";
import { vi } from "@/content/vi";

type Show = (message: string, tone?: ToastProps["tone"]) => void;
const ToastContext = createContext<Show>(() => {});

/** Thông báo kết quả, đặt ở layout nên vẫn còn khi chuyển trang sau khi lưu. */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ id: number; message: string; tone: ToastProps["tone"] } | null>(null);
  const show = useCallback<Show>((message, tone = "success") => setToast({ id: Date.now(), message, tone }), []);
  const close = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast || toast.tone === "danger") return;
    const timer = setTimeout(close, 6000);
    return () => clearTimeout(timer);
  }, [toast, close]);

  return (
    <ToastContext value={show}>
      {children}
      {toast && <Toast key={toast.id} className="top-17 bottom-auto!" message={toast.message} tone={toast.tone} closeLabel={vi.common.close} onClose={close} />}
    </ToastContext>
  );
}
