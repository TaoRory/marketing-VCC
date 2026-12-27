import type { Metadata } from "next";
import { MemberManager } from "@/components/settings/member-manager";
import { vi } from "@/content/vi";
import { isAdminEmail } from "@/lib/env";
import { listMembers } from "@/server/admin";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: `${vi.members.title} | ${vi.nav.brand}` };

export default async function MembersPage() {
  const actor = await requireAdmin();
  const members = await listMembers();
  return (
    <MemberManager members={members} selfId={actor.id}
      systemAdminIds={members.filter(m => isAdminEmail(m.email)).map(m => m.id)} />
  );
}
