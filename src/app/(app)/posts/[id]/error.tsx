"use client";

import { PageError } from "@/components/posts/page-states";
import { vi } from "@/content/vi";

export default function PostError({ error, retry }: { error: unknown; retry: () => void }) {
  return <PageError title={vi.post.title} error={error} retry={retry} />;
}
