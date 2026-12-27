import type { ReactNode } from "react";

export type EmptyStateProps = { title: string; description?: ReactNode; action?: ReactNode; className?: string };

export function EmptyState({ title, description, action, className = "" }: EmptyStateProps) {
  return (
    <div className={`ui-empty grid justify-items-start gap-2 ${className}`}>
      <p className="font-semibold">{title}</p>
      {description && <div className="max-w-prose text-muted">{description}</div>}
      {action}
    </div>
  );
}
