"use client";

import { LoadError } from "@/components/dashboard/load-error";

export default function RootError(props: { error: unknown; retry: () => void }) {
  return <main className="mx-auto max-w-2xl px-gutter"><LoadError {...props} /></main>;
}
