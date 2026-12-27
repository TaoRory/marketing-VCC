import type { ComponentProps } from "react";

const styles = {
  primary: "bg-brand text-on-brand enabled:hover:bg-brand-hover",
  secondary: "border border-brand bg-surface text-brand enabled:hover:bg-brand-soft",
  ghost: "text-brand enabled:hover:bg-subtle",
  danger: "border border-danger bg-danger-soft text-danger enabled:hover:underline",
};

export type ButtonProps = ComponentProps<"button"> & {
  variant?: keyof typeof styles;
  busy?: boolean;
};

export function Button({
  type = "button", variant = "primary", busy, disabled, className = "", ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`ui-target inline-flex shrink-0 items-center justify-center gap-2 rounded-ui px-3 py-1.5 text-body font-semibold whitespace-nowrap disabled:border-line disabled:bg-subtle disabled:text-muted ${styles[variant]} ${className}`}
    />
  );
}
