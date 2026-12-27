"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";
import { IconButton } from "./icon-button";

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  closeLabel: string;
  children: ReactNode;
  footer?: ReactNode;
  initialFocusRef?: RefObject<HTMLElement | null>;
  className?: string;
};

function Modal({
  open, onClose, title, closeLabel, children, footer, initialFocusRef, className = "", kind,
}: DialogProps & { kind: "dialog" | "sheet" | "drawer" }) {
  const ref = useRef<HTMLDialogElement>(null);
  const heading = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el || !open) return;
    const trigger = document.activeElement;
    el.showModal();
    initialFocusRef?.current?.focus();
    return () => {
      el.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [open, initialFocusRef]);

  const drawer = kind === "drawer";
  const position = {
    sheet: "ml-auto mr-0 my-0 h-dvh max-h-dvh w-full max-w-[35rem] bg-surface text-ink sm:rounded-l-panel",
    dialog: "m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg rounded-panel bg-surface text-ink",
    drawer: "ui-dark mr-auto ml-0 my-0 h-dvh max-h-dvh w-[17rem] max-w-[85vw] bg-side text-side-ink",
  }[kind];
  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (drawer && event.target === event.currentTarget) onClose(); }}
      className={`fixed inset-0 overflow-hidden shadow-xl open:flex open:flex-col ${position} ${className}`}
    >
      <header className={`flex shrink-0 items-center justify-between gap-4 border-b px-4 ${drawer ? "h-14 border-side-line" : "border-line py-3 sm:px-6"}`}>
        <h2 id={heading}>{title}</h2>
        <IconButton label={closeLabel} onClick={onClose} className={drawer ? "text-side-ink! hover:bg-side-hover!" : ""}><X aria-hidden /></IconButton>
      </header>
      <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${drawer ? "" : "p-4 sm:p-6"}`}>{children}</div>
      {footer && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
          {footer}
        </footer>
      )}
    </dialog>
  );
}

export function Dialog(props: DialogProps) {
  return <Modal {...props} kind="dialog" />;
}

export function Sheet(props: DialogProps) {
  return <Modal {...props} kind="sheet" />;
}

/** Trình đơn trượt từ trái trên màn hình hẹp. Bấm ra ngoài để đóng. */
export function Drawer(props: DialogProps) {
  return <Modal {...props} kind="drawer" />;
}
