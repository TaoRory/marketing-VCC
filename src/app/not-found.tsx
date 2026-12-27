import { LinkButton } from "@/components/dashboard/link-button";
import { vi } from "@/content/vi";

export default function NotFound() {
  return (
    <main className="mx-auto grid max-w-2xl justify-items-start gap-3 px-gutter py-20">
      <h1>{vi.page.notFound}</h1>
      <p className="text-muted">{vi.page.notFoundHint}</p>
      <LinkButton href="/">{vi.page.home}</LinkButton>
    </main>
  );
}
