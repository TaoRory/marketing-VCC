/** Số thứ tự trong vòng tròn; strong là nền đỏ thương hiệu. */
export function Rank({ n, strong }: { n: number; strong: boolean }) {
  return (
    <span className={`inline-grid size-6 shrink-0 place-items-center rounded-full text-meta font-semibold ${strong ? "bg-brand text-on-brand" : "bg-subtle text-muted"}`}>
      {n}
    </span>
  );
}
