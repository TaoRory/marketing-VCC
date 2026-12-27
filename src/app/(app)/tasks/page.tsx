import type { Metadata } from "next";
import { TaskList, type Task, type TaskStep } from "@/components/dashboard/task-list";
import { PageHeader } from "@/components/ui";
import { vi } from "@/content/vi";
import { POST_STATUSES, type Actor, type PostView } from "@/domain/types";
import { vnDate } from "@/domain/week";
import { allowedTransitions } from "@/domain/workflow";
import { listPosts } from "@/server/posts";
import { requireActor } from "@/server/session";

const t = vi.tasks;
export const metadata: Metadata = { title: `${t.title} | ${vi.nav.brand}` };

function nextStep(actor: Actor, post: PostView): TaskStep {
  const allowed = allowedTransitions(actor, post);
  if (post.status === "published" && post.publishedUrl) return { kind: "published", url: post.publishedUrl };
  if (post.status === "planned" && allowed.includes("in_progress")) return { kind: "quick", to: "in_progress" };
  if (post.status === "in_progress" && allowed.includes("in_review")) {
    // Chưa có nội dung thì chưa có gì để duyệt: dẫn tới trang bài để viết.
    return post.caption ? { kind: "quick", to: "in_review" } : { kind: "open", label: t.write, primary: true };
  }
  if (post.status === "changes_requested" && allowed.includes("in_review")) {
    return { kind: "open", label: vi.post.resume, primary: true };
  }
  if (post.status === "approved" && allowed.includes("published")) {
    return { kind: "open", label: vi.post.publish, primary: true };
  }
  return { kind: "open", label: vi.common.openPost, primary: false };
}

export default async function TasksPage() {
  const actor = await requireActor();
  const posts = await listPosts({ assigneeId: actor.id, status: POST_STATUSES.filter(s => s !== "cancelled") });
  const tasks = posts.map((post): Task => ({
    post: { ...post, brief: null, caption: null, media: [] },
    step: nextStep(actor, post),
  }));
  const todo = posts.filter(p => p.status !== "published" && p.status !== "in_review").length;

  return (
    <div className="grid gap-section">
      <PageHeader title={t.title} description={todo > 0 ? t.summary(todo) : t.description} />
      <TaskList tasks={tasks} today={vnDate(new Date())} />
    </div>
  );
}
