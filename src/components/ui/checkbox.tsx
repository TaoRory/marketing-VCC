import type { ComponentProps, ReactNode } from "react";

export type CheckboxProps = Omit<ComponentProps<"input">, "type" | "children"> & {
  label: ReactNode;
  hideLabel?: boolean;
};

export function Checkbox({ label, hideLabel, className = "", ...props }: CheckboxProps) {
  return (
    <label className={`ui-target inline-flex cursor-pointer items-center gap-2 has-disabled:cursor-not-allowed has-disabled:text-muted ${hideLabel ? "justify-center" : ""} ${className}`}>
      <input {...props} type="checkbox" className="size-5 shrink-0 accent-brand" />
      <span className={hideLabel ? "sr-only" : undefined}>{label}</span>
    </label>
  );
}
