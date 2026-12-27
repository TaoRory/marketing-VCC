import type { ComponentProps } from "react";

export type TableShellProps = ComponentProps<"table"> & { label: string; wrapperClassName?: string };

export function TableShell({ label, children, wrapperClassName = "", className = "", ...props }: TableShellProps) {
  return (
    <div role="region" aria-label={label} tabIndex={0}
      className={`ui-table-wrap ${wrapperClassName}`}>
      <table {...props} className={`ui-table ${className}`}>
        <caption className="sr-only">{label}</caption>
        {children}
      </table>
    </div>
  );
}
