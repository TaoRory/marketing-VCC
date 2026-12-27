import type { ReactNode } from "react";
import { ToastProvider } from "@/components/posts/toast-provider";
import { CreatePostButton } from "@/components/shell/create-post-button";
import { listChannels, listMembers } from "@/server/admin";
import { requireActor, signOutAction } from "@/server/session";
import { AppFrame } from "./app-frame";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const actor = await requireActor();
  const create = actor.role === "admin"
    ? await Promise.all([listChannels({ activeOnly: true }), listMembers({ activeOnly: true })])
    : null;
  return (
    <ToastProvider>
      <AppFrame
        user={{ name: actor.name, role: actor.role, title: actor.title }}
        signOut={signOutAction}
        action={create && <CreatePostButton channels={create[0]} members={create[1]} />}
      >
        {children}
      </AppFrame>
    </ToastProvider>
  );
}
