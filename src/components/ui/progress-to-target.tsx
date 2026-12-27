export type ProgressToTargetProps = {
  actual: number;
  min: number;
  max?: number;
  label: string;
  className?: string;
};

/** Thanh kiểu CRM: số thực đăng nằm trong thanh, vạch đứng là mục tiêu tối thiểu. Câu đầy đủ ở label. */
export function ProgressToTarget({ actual, min, max = min, label, className = "" }: ProgressToTargetProps) {
  const ceiling = Math.max(1, min, max);
  const percent = (n: number) => Math.min(100, Math.max(0, n / ceiling * 100));
  return (
    <div className={`grid gap-1.5 ${className}`}>
      <div role="meter" aria-label={label} aria-valuetext={label}
        aria-valuemin={0} aria-valuemax={Math.max(ceiling, actual)} aria-valuenow={actual}
        className="relative h-6 overflow-hidden rounded bg-subtle">
        <div style={{ width: `${percent(actual)}%` }} className="h-full bg-bar" />
        <span aria-hidden className="absolute inset-y-0 left-2 flex items-center text-meta font-semibold text-ink">{actual}</span>
        {min > 0 && min < max && (
          <span className="absolute inset-y-0 w-0.5 bg-ink" style={{ left: `${percent(min)}%` }} />
        )}
      </div>
      <span className="text-meta text-muted">{label}</span>
    </div>
  );
}
