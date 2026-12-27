import Link from "next/link";
import type { ComponentProps } from "react";

const styles = {
  primary: "bg-brand text-on-brand hover:bg-brand-hover",
  secondary: "border border-brand bg-surface text-brand hover:bg-brand-soft",
  ghost: "text-brand hover:bg-subtle",
};

export type LinkButtonProps = ComponentProps<typeof Link> & { variant?: keyof typeof styles };

/** Liên kết có dáng như Button, dùng khi thao tác là đi tới trang khác. */
export function LinkButton({ variant = "secondary", className = "", ...props }: LinkButtonProps) {
  return (
    <Link
      {...props}
      className={`ui-target inline-flex shrink-0 items-center justify-center gap-2 rounded-ui px-3 py-1.5 font-semibold whitespace-nowrap ${styles[variant]} ${className}`}
    />
  );
}
