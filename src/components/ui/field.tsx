import type { ComponentProps, ReactNode } from "react";

export type FieldProps = {
  htmlFor: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  children: ReactNode;
  className?: string;
};

export function Field({ htmlFor, label, hint, error, children, className = "" }: FieldProps) {
  return (
    <div className={`grid min-w-0 gap-1.5 ${className}`}>
      <label className="font-medium" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && <div id={`${htmlFor}-hint`} className="text-meta text-muted">{hint}</div>}
      {error && <div role="alert" id={`${htmlFor}-error`} className="text-body text-danger">{error}</div>}
    </div>
  );
}

export function Input({ className = "", ...props }: ComponentProps<"input">) {
  return <input {...props} className={`ui-input ${className}`} />;
}

export function Textarea({ className = "", rows = 5, ...props }: ComponentProps<"textarea">) {
  return <textarea {...props} rows={rows} className={`ui-input resize-y ${className}`} />;
}

/** filter: ô chọn trên thanh lọc, chữ và viền màu thương hiệu. Trong form để mặc định. */
export function Select({ className = "", filter, ...props }: ComponentProps<"select"> & { filter?: boolean }) {
  return <select {...props} className={`ui-input ${filter ? "ui-filter" : ""} ${className}`} />;
}
