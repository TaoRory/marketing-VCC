"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui";
import { vi } from "@/content/vi";
import { LinkButton } from "./link-button";

export function LoadError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => console.error(error), [error]);
  return (
    <div role="alert" className="grid justify-items-start gap-3 py-8">
      <h1>{vi.page.error}</h1>
      <p className="text-muted">{vi.page.errorHint}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => retry()}>{vi.common.retry}</Button>
        <LinkButton href="/">{vi.page.home}</LinkButton>
      </div>
    </div>
  );
}
