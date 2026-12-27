import { Badge } from "@/components/ui";
import { vi } from "@/content/vi";

/** Người chưa có email được lưu tạm bằng địa chỉ giả có đuôi này: vẫn giao bài được nhưng không đăng nhập được. */
const PLACEHOLDER = "@chua-co-email.invalid";
export const hasNoEmail = (email: string) => email.trim().toLowerCase().endsWith(PLACEHOLDER);

/** Địa chỉ email, hoặc "Chưa có email" kèm nhãn cảnh báo. Không bao giờ hiện địa chỉ giả. */
export function MemberEmail({ email, badge = true }: { email: string; badge?: boolean }) {
  if (!hasNoEmail(email)) return email;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      {vi.members.noEmail}
      {badge && <Badge tone="warning">{vi.members.cannotSignIn}</Badge>}
    </span>
  );
}
