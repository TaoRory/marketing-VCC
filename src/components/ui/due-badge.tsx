import {
  CalendarCheck, CircleSlash, Clock3, ClockAlert, TimerOff, TriangleAlert, type LucideIcon,
} from "lucide-react";
import type { DueState } from "@/domain/types";
import { Badge, type Tone } from "./badge";

const look: Record<DueState, [Tone, LucideIcon]> = {
  upcoming: ["neutral", Clock3],
  due: ["warning", ClockAlert],
  overdue: ["danger", TriangleAlert],
  on_time: ["success", CalendarCheck],
  late: ["warning", TimerOff],
  cancelled: ["neutral", CircleSlash],
};

export type DueBadgeProps = { state: DueState; label: string; className?: string };

export function DueBadge({ state, label, className }: DueBadgeProps) {
  const [tone, Icon] = look[state];
  return <Badge tone={tone} className={className}><Icon size={14} aria-hidden />{label}</Badge>;
}
