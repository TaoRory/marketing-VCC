import { BriefcaseBusiness, Globe, Mail, MessageCircle, Music2, Newspaper, Play, Users, type LucideIcon } from "lucide-react";
import type { ChannelKind } from "@/domain/types";

const icons: Record<ChannelKind, LucideIcon> = {
  website: Globe, linkedin: BriefcaseBusiness, facebook: Users, tiktok: Music2, zalo: MessageCircle,
  youtube: Play, email: Mail, press: Newspaper,
};

export type ChannelMarkProps = { kind: ChannelKind; label?: string; className?: string };

export function ChannelMark({ kind, label, className = "" }: ChannelMarkProps) {
  const Icon = icons[kind];
  return (
    <span className={`inline-flex min-w-0 items-center gap-1.5 font-medium ${className}`}>
      <Icon size={16} className="shrink-0 text-muted" aria-hidden />
      {label}
    </span>
  );
}
