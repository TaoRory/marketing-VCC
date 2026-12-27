import {
  CalendarDays, CircleCheck, CircleSlash, FilePenLine, MessageSquareText, RotateCcw, Stamp,
  type LucideIcon,
} from "lucide-react";
import type { PostStatus } from "@/domain/types";
import { Badge, type Tone } from "./badge";

const look: Record<PostStatus, [Tone, LucideIcon]> = {
  planned: ["neutral", CalendarDays],
  in_progress: ["info", FilePenLine],
  in_review: ["review", MessageSquareText],
  changes_requested: ["warning", RotateCcw],
  approved: ["success", Stamp],
  published: ["success", CircleCheck],
  cancelled: ["neutral", CircleSlash],
};

export type StatusBadgeProps = { status: PostStatus; label: string; className?: string };

export function StatusBadge({ status, label, className }: StatusBadgeProps) {
  const [tone, Icon] = look[status];
  return <Badge tone={tone} className={className}><Icon size={14} aria-hidden />{label}</Badge>;
}
