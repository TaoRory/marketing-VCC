"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CreatePostSheet } from "@/components/posts/create-post-sheet";
import { buildQuery } from "@/components/posts/format";
import { useToast } from "@/components/posts/toast-provider";
import { Button } from "@/components/ui";
import { vi } from "@/content/vi";
import type { AssetView, ChannelView, MemberView } from "@/domain/types";
import { vnDate, weekStartOfYmd } from "@/domain/week";

/** Tạo bài từ bất kỳ trang nào; xong thì mở lịch của tuần có bài vừa tạo. */
export function CreatePostButton({ channels, members }: { channels: ChannelView[]; members: MemberView[] }) {
  const router = useRouter();
  const toast = useToast();
  /** Ngày mặc định lấy lúc bấm; null là đang đóng. */
  const [date, setDate] = useState<string | null>(null);
  const [assets, setAssets] = useState<AssetView[]>([]);
  return (
    <>
      <Button aria-label={vi.common.createPost} onClick={() => { setAssets([]); setDate(vnDate(new Date())); }}>
        <Plus size={18} aria-hidden /><span className="max-md:sr-only">{vi.common.createPost}</span>
      </Button>
      {date && (
        <CreatePostSheet channels={channels} members={members} assets={assets} onAssetsChange={setAssets}
          defaultDate={date} onClose={() => setDate(null)}
          onCreated={(ids, firstDate) => {
            setDate(null);
            toast(vi.post.created(ids.length));
            router.push(buildQuery("/plan", { week: weekStartOfYmd(firstDate) }));
          }} />
      )}
    </>
  );
}
