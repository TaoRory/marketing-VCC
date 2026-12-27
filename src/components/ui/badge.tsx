import type { ComponentProps } from "react";

const tones = {
  neutral: "bg-subtle text-muted",
  brand: "bg-brand-soft text-brand",
  info: "bg-info-soft text-info",
  review: "bg-review-soft text-review",
  warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
};

export type Tone = keyof typeof tones;
export type BadgeProps = ComponentProps<"span"> & { tone?: Tone };

export function Badge({ tone = "neutral", className = "", ...props }: BadgeProps) {
  return (
    <span
      {...props}
      className={`inline-flex max-w-full items-center gap-1 rounded px-2 py-0.5 text-meta font-medium [&_svg]:shrink-0 ${tones[tone]} ${className}`}
    />
  );
}
