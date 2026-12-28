import { Flag } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar, Badge, ChannelMark, DueBadge, Rank, StatusBadge } from "@/components/ui";
import { vi } from "@/content/vi";
import type { PostView } from "@/domain/types";
import { needsCarefulReview } from "@/domain/workflow";
import { postHref, shortDateTime } from "./format";

export type PostItemProps = {
  post: PostView;
  /** Đường dẫn hiện tại kèm bộ lọc, để trang chi tiết quay về đúng chỗ. */
  from?: string;
  /** Nút hoặc liên kết thêm (việc tiếp theo, đổi lịch...). */
  action?: ReactNode;
  /** Thứ tự cần xử lý. Vòng tròn đỏ là bài đã tới hoặc quá giờ hẹn. */
  rank?: number;
  className?: string;
};

const isUrgent = (post: PostView) => post.dueState === "overdue" || post.dueState === "due";

/** Nền và vạch đỏ cho bài quan trọng chưa duyệt. */
export const importantTint = (post: PostView) =>
  needsCarefulReview(post) ? "bg-danger-soft shadow-[inset_3px_0_0_var(--color-danger)] [&>td:first-child]:pl-3!" : "";

export function ImportantBadge({ post, className = "" }: { post: PostView; className?: string }) {
  if (!post.important) return null;
  return <Badge tone="danger" className={`bg-danger! text-on-brand! ${className}`}><Flag size={14} aria-hidden />{vi.post.important}</Badge>;
}

export function PostTitle({ post, from, className = "" }: Pick<PostItemProps, "post" | "from" | "className">) {
  return (
    <Link href={postHref(post.id, from)} title={post.title}
      // Trên điện thoại vùng bấm cao thêm 11px mỗi phía mà không đẩy bố cục.
      className={`font-semibold underline-offset-4 hover:underline ${needsCarefulReview(post) ? "text-danger" : ""} max-md:-my-[11px] max-md:py-[11px] ${className}`}>
      <span className="line-clamp-2 wrap-anywhere">{post.title}</span>
    </Link>
  );
}

/** Tên người phụ trách kèm ảnh chữ cái, "Chưa giao" nổi bật khi trống. */
export function AssigneeName({ post, avatar = true }: { post: PostView; avatar?: boolean }) {
  if (!post.assignee) return <span className="font-semibold text-danger">{vi.common.unassigned}</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      {avatar && <span aria-hidden className="contents"><Avatar name={post.assignee.name} className="size-6!" /></span>}
      <span className="min-w-0 wrap-anywhere">{post.assignee.name}</span>
    </span>
  );
}

/** Trạng thái và hạn; bài hủy chỉ có một nhãn. */
export function PostBadges({ post, due = true }: { post: PostView; due?: boolean }) {
  return (
    <span className="flex flex-wrap gap-1">
      <ImportantBadge post={post} />
      <StatusBadge status={post.status} label={vi.status[post.status]} />
      {due && post.status !== "cancelled" && <DueBadge state={post.dueState} label={vi.due[post.dueState]} />}
    </span>
  );
}

/** Tiêu đề cột đi cùng PostRow, đặt trong <thead> của TableShell. */
export function PostRowHead({ action }: { action?: string }) {
  return (
    <tr>
      <th scope="col">{vi.common.post}</th>
      <th scope="col">{vi.common.channel}</th>
      <th scope="col">{vi.common.assignee}</th>
      <th scope="col">{vi.common.scheduledAt}</th>
      {action && <th scope="col">{action}</th>}
    </tr>
  );
}

/** Một hàng bảng: Bài và trạng thái / Kênh / Người phụ trách / Lịch và hạn / (thao tác). */
export function PostRow({ post, from, action, rank, className = "" }: PostItemProps) {
  return (
    <tr className={`h-17 ${importantTint(post)} ${className}`}>
      <td>
        <div className="flex items-start gap-3">
          {rank !== undefined && <Rank n={rank} strong={isUrgent(post)} />}
          <div className="min-w-0">
            <PostTitle post={post} from={from} />
            <span className="mt-1 flex flex-wrap gap-1"><ImportantBadge post={post} /><StatusBadge status={post.status} label={vi.status[post.status]} /></span>
          </div>
        </div>
      </td>
      <td><ChannelMark kind={post.channel.kind} label={post.channel.name} /></td>
      <td><AssigneeName post={post} /></td>
      <td>
        <span className="block whitespace-nowrap">{shortDateTime(post.scheduledAt)}</span>
        {post.status !== "cancelled" && <DueBadge state={post.dueState} label={vi.due[post.dueState]} className="mt-1" />}
      </td>
      {action !== undefined && <td>{action}</td>}
    </tr>
  );
}

/** Dạng danh sách cho điện thoại: tiêu đề và hạn, kênh và người, giờ và trạng thái. */
export function PostCard({ post, from, action, rank, className = "" }: PostItemProps) {
  return (
    <article className={`grid gap-1.5 py-3 ${needsCarefulReview(post) ? `px-3 ${importantTint(post)}` : ""} ${className}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          {rank !== undefined && <Rank n={rank} strong={isUrgent(post)} />}
          <PostTitle post={post} from={from} />
        </div>
        {post.status !== "cancelled" && (
          <DueBadge state={post.dueState} label={vi.due[post.dueState]} className="shrink-0" />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <ChannelMark kind={post.channel.kind} label={post.channel.name} />
        <AssigneeName post={post} avatar={false} />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>{shortDateTime(post.scheduledAt)}</span>
        <ImportantBadge post={post} />
        <StatusBadge status={post.status} label={vi.status[post.status]} />
        {action && <span className="ml-auto">{action}</span>}
      </div>
    </article>
  );
}
