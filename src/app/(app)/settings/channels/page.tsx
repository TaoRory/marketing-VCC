import type { Metadata } from "next";
import { ChannelManager } from "@/components/settings/channel-manager";
import { PageHeader } from "@/components/ui";
import { vi } from "@/content/vi";
import { listChannels } from "@/server/admin";
import { requireAdmin } from "@/server/session";

export const metadata: Metadata = { title: `${vi.channels.title} | ${vi.nav.brand}` };

export default async function ChannelsPage() {
  await requireAdmin();
  return (
    <div className="grid gap-section">
      <PageHeader title={vi.channels.title} description={vi.channels.description} />
      <ChannelManager channels={await listChannels()} />
    </div>
  );
}
