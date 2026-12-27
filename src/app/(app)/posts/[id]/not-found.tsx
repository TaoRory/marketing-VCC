import Link from "next/link";
import { EmptyState } from "@/components/ui";
import { vi } from "@/content/vi";

export default function PostNotFound() {
  return (
    <div className="grid gap-4">
      <h1>{vi.post.notFound}</h1>
      <EmptyState title={vi.post.notFoundHint}
        action={<Link href="/plan" className="ui-target inline-flex items-center font-semibold text-brand underline">{vi.dashboard.viewPlan}</Link>} />
    </div>
  );
}
