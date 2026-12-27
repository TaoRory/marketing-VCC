"use client";

import { PageError } from "@/components/posts/page-states";
import { vi } from "@/content/vi";

export default function PlanError({ error, retry }: { error: unknown; retry: () => void }) {
  return <PageError title={vi.plan.title} error={error} retry={retry} />;
}
