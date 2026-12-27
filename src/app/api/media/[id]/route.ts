import { thumbnailResponse } from "@/server/drive/media";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return thumbnailResponse(request, (await params).id);
}
