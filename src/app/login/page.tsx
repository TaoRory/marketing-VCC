import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { MemberEmail } from "@/components/settings/member-email";
import { SubmitButton } from "@/components/settings/submit-button";
import { roleLabel, vi } from "@/content/vi";
import { devLoginAction, devLoginMembers, getActor, signInWithGoogleAction } from "@/server/session";

export const metadata: Metadata = { title: `${vi.login.title} | ${vi.nav.brand}` };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getActor()) redirect("/");
  const [{ error }, devMembers] = await Promise.all([searchParams, devLoginMembers()]);
  const errors: Record<string, string> = vi.login.errors;
  const message = error === undefined
    ? null
    : typeof error === "string" && Object.hasOwn(errors, error) ? errors[error] : errors.generic;

  return (
    <main className="mx-auto grid w-full max-w-[29rem] gap-6 px-4 pt-12 pb-12 md:pt-[14vh]">
      <p className="flex items-center justify-center gap-3 text-section font-semibold">
        <Image src="/vietcham-logo.png" alt="" width={56} height={56} loading="eager" />
        {vi.nav.brand}
      </p>
      <div className="ui-card grid gap-6 p-5 md:p-8">
      <div className="grid gap-2">
        <h1>{vi.login.title}</h1>
        <p className="text-muted">{vi.login.hint}</p>
      </div>
      <div className="grid gap-3">
        {message && (
          <p role="alert" className="rounded-ui border border-danger bg-danger-soft px-3 py-2 text-danger">{message}</p>
        )}
        <form action={signInWithGoogleAction}>
          <SubmitButton pendingLabel={vi.login.pending} className="w-full">{vi.login.google}</SubmitButton>
        </form>
      </div>
      {devMembers && (
        <section aria-labelledby="dev-login" className="grid gap-3 border-t border-line pt-6">
          <div>
            <h2 id="dev-login">{vi.login.dev}</h2>
            <p className="text-meta text-muted">{vi.login.devHint}</p>
          </div>
          <ul className="grid gap-2">
            {devMembers.map(member => (
              <li key={member.email}>
                <form action={devLoginAction}>
                  <input type="hidden" name="email" value={member.email} />
                  <SubmitButton variant="secondary" pendingLabel={vi.login.pending} className="w-full justify-between! text-left">
                    <span className="min-w-0 wrap-anywhere">
                      {member.name}
                      <span className="block text-meta font-normal text-muted"><MemberEmail email={member.email} badge={false} /></span>
                    </span>
                    <span className="text-meta font-normal text-muted">{roleLabel(member)}</span>
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
      </div>
    </main>
  );
}
