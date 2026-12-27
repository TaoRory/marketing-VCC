import { X } from "lucide-react";
import { IconButton } from "./icon-button";

export type ToastProps = {
  message: string;
  tone?: "success" | "danger" | "info";
  closeLabel: string;
  onClose: () => void;
  className?: string;
};

const tones = { success: "border-success", danger: "border-danger", info: "border-info" };

export function Toast({ message, tone = "info", closeLabel, onClose, className = "" }: ToastProps) {
  return (
    <div className={`no-print fixed right-4 bottom-4 z-50 flex w-[calc(100%-2rem)] max-w-sm items-center justify-between gap-3 rounded-panel border-l-4 bg-surface py-2 pr-2 pl-4 text-ink shadow-lg ring-1 ring-line ${tones[tone]} ${className}`}>
      <p role={tone === "danger" ? "alert" : "status"}>{message}</p>
      <IconButton label={closeLabel} onClick={onClose}><X aria-hidden /></IconButton>
    </div>
  );
}
