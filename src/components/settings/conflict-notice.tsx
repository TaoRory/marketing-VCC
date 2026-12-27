import { vi } from "@/content/vi";

/** Báo người khác vừa sửa, kèm giá trị đang lưu của những trường cả hai cùng sửa. */
export function ConflictNotice({ overlaps }: { overlaps: { label: string; value: string }[] }) {
  return (
    <div role="alert" className="grid gap-1 rounded-ui bg-warning-soft px-3 py-2 text-warning">
      <p>{vi.common.editConflict}</p>
      {overlaps.map(({ label, value }) => (
        <p key={label} className="font-semibold wrap-anywhere">{vi.common.savedValue(label, value || "—")}</p>
      ))}
    </div>
  );
}
