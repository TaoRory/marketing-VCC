"use client";

import { Search } from "lucide-react";
import Form from "next/form";
import { useEffect, useRef, useState } from "react";
import { vi } from "@/content/vi";

const t = vi.search;

/** Ô tìm bài trên thanh đầu: Enter để xem kết quả ở /search, Ctrl+K để đưa con trỏ vào ô. */
export function SearchBox({ query }: { query: string }) {
  const [text, setText] = useState(query);
  const [seen, setSeen] = useState(query);
  // Từ khóa đổi do chuyển trang hoặc nút quay lại của trình duyệt.
  if (seen !== query) {
    setSeen(query);
    setText(query);
  }
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const focus = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
      // Đang mở hộp thoại thì ô này nằm phía sau, không nhận được con trỏ.
      if (document.querySelector("dialog:modal")) return;
      event.preventDefault();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);
  return (
    <search className="min-w-0 flex-1">
      <Form action="/search" className="flex items-center rounded-ui bg-surface text-ink focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus">
        <button type="submit" aria-label={t.submit} title={t.submit}
          className="ui-target inline-flex shrink-0 items-center justify-center rounded-ui text-muted hover:text-brand focus-visible:text-brand focus-visible:outline-none">
          <Search size={18} aria-hidden />
        </button>
        <input ref={input} type="search" name="q" aria-label={t.placeholder} placeholder={t.placeholder} aria-keyshortcuts="Control+K"
          maxLength={200} value={text} onChange={e => setText(e.target.value)}
          className="h-9 min-w-0 flex-1 bg-transparent pr-2 text-ellipsis focus-visible:outline-none max-md:h-11 max-md:text-base" />
        <span aria-hidden className="mr-2 hidden shrink-0 gap-1 text-[0.6875rem]/5 font-medium text-muted lg:flex">
          <kbd className="rounded bg-subtle px-1.5 font-sans">Ctrl</kbd><kbd className="rounded bg-subtle px-1.5 font-sans">K</kbd>
        </span>
      </Form>
    </search>
  );
}
