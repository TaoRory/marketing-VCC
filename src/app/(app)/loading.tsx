import { Skeleton } from "@/components/ui";
import { vi } from "@/content/vi";

export default function Loading() {
  return (
    <div aria-busy="true" className="grid gap-4">
      <p role="status" className="sr-only">{vi.common.loading}</p>
      <div className="grid gap-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-full max-w-md" />
      </div>
      <div className="ui-card grid gap-3 p-4 md:p-6">
        {[1, 2, 3, 4, 5, 6].map(i => <Skeleton key={i} className="h-14 w-full" />)}
      </div>
    </div>
  );
}
