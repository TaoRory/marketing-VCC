"use client";

import { PageError } from "@/components/posts/page-states";
import { vi } from "@/content/vi";

export default function LibraryError({ error, retry }: { error: unknown; retry: () => void }) {
  return <PageError title={vi.library.title} error={error} retry={retry} />;
}
