"use client";

import { useId } from "react";

export type SegmentedControlProps<T extends string> = {
  label: string;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
};

export function SegmentedControl<T extends string>({
  label, options, value, onChange, className = "",
}: SegmentedControlProps<T>) {
  const name = useId();
  return (
    <fieldset className={`inline-flex flex-wrap rounded-ui border border-line bg-subtle ${className}`}>
      <legend className="sr-only">{label}</legend>
      {options.map(option => (
        <label key={option.value} className="relative">
          <input type="radio" name={name} value={option.value} checked={option.value === value}
            onChange={() => onChange(option.value)} disabled={option.disabled}
            className="peer sr-only focus-visible:outline-none" />
          <span className="ui-target flex cursor-pointer items-center justify-center rounded-[0.4375rem] px-3 font-medium text-muted hover:text-ink peer-checked:bg-brand peer-checked:font-semibold peer-checked:text-on-brand peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:cursor-not-allowed">
            {option.label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}
