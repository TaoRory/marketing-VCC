"use client";

import { PageError } from "@/components/posts/page-states";
import { vi } from "@/content/vi";

export default function YearPlanError({ error, retry }: { error: unknown; retry: () => void }) {
  return <PageError title={vi.nav.yearPlan} error={error} retry={retry} />;
}
