"use client";

import { useCallback, useSyncExternalStore } from "react";

// Chuỗi lưu theo tab (sessionStorage), giữ được qua chuyển trang và tải lại. Dùng cho bản nháp và tệp đã chọn.
const memory = new Map<string, string>();
const listeners = new Set<() => void>();

function readValue(key: string): string | null {
  const held = memory.get(key);
  if (held !== undefined) return held;
  try {
    const stored = sessionStorage.getItem(key);
    if (stored !== null) memory.set(key, stored);
    return stored;
  } catch {
    return null;
  }
}

function writeValue(key: string, value: string | null) {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, value);
  } catch {
    // Trình duyệt chặn lưu hoặc hết chỗ: vẫn giữ trong bộ nhớ của trang.
  }
  listeners.forEach((notify) => notify());
}

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};

export function useSessionValue(key: string): [string | null, (value: string | null) => void] {
  const value = useSyncExternalStore(subscribe, () => readValue(key), () => null);
  const set = useCallback((next: string | null) => writeValue(key, next), [key]);
  return [value, set];
}
