import { asc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db, schema } from "@/db";
import type { Actor } from "@/domain/types";
import { NOT_ALLOWED, findActiveMember, getAuth } from "@/lib/auth";
import { isDevLoginEnabled, isGoogleLoginConfigured } from "@/lib/env";

/** Người đang đăng nhập. Tra bảng `member` ở mỗi request nên khoá một người có tác dụng ngay. */
export const getActor = cache(async (): Promise<Actor | null> => {
  // Đọc header trước: lúc build, Next dừng ở đây và biết trang là động, nên không cần bí mật.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  const member = await findActiveMember(session.user.email);
  return member && { id: member.id, name: member.name, email: member.email, role: member.role, title: member.title };
});

export async function requireActor(): Promise<Actor> {
  return (await getActor()) ?? redirect("/login");
}

export async function requireAdmin(): Promise<Actor> {
  const actor = await requireActor();
  if (actor.role !== "admin") redirect("/");
  return actor;
}

export async function signOutAction(): Promise<void> {
  "use server";
  await getAuth().api.signOut({ headers: await headers() });
  redirect("/login");
}

/* ---------- Dành cho trang /login (server component): <form action={...}> ---------- */

/** Nút "Đăng nhập bằng Google". Lỗi quay về /login?error=<mã>. */
export async function signInWithGoogleAction(): Promise<void> {
  "use server";
  if (!isGoogleLoginConfigured()) redirect("/login?error=google_not_configured");
  const { url } = await getAuth().api.signInSocial({
    body: { provider: "google", callbackURL: "/", errorCallbackURL: "/login" },
    headers: await headers(),
  });
  redirect(url ?? "/login?error=unexpected");
}

/** Form dev, có trường `email`. Chỉ hiện khi `devLoginMembers()` khác null. */
export async function devLoginAction(form: FormData): Promise<void> {
  "use server";
  if (!isDevLoginEnabled()) redirect("/login");
  const ok = await getAuth()
    .api.devLogin({ body: { email: String(form.get("email") ?? "") }, headers: await headers() })
    .then(() => true, () => false);
  redirect(ok ? "/" : `/login?error=${NOT_ALLOWED}`);
}

/** Danh sách để chọn khi đăng nhập dev; null nghĩa là không được hiện form dev. */
export async function devLoginMembers(): Promise<{ email: string; name: string; role: Actor["role"]; title: string | null }[] | null> {
  if (!isDevLoginEnabled()) return null;
  return db
    .select({ email: schema.member.email, name: schema.member.name, role: schema.member.role, title: schema.member.title })
    .from(schema.member)
    .where(eq(schema.member.active, true))
    .orderBy(asc(schema.member.role), asc(schema.member.name));
}
