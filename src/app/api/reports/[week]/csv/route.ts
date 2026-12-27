import { isWeekStart } from "@/domain/week";
import { getClosedReport, getWeekSnapshot, weekReportCsv } from "@/server/reports";
import { getActor } from "@/server/session";

export async function GET(_request: Request, { params }: { params: Promise<{ week: string }> }) {
  if (!(await getActor())) return new Response(null, { status: 401 });
  const { week } = await params;
  if (!isWeekStart(week)) return new Response(null, { status: 404 });
  // Tuần đã chốt: số liệu và danh sách bài đều là bản đóng băng lúc chốt. Tuần chưa chốt: dữ liệu hiện tại, đọc nhất quán.
  const closed = await getClosedReport(week);
  const { report, posts } = closed ?? (await getWeekSnapshot(week));
  return new Response(weekReportCsv(report, posts), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="bao-cao-tuan-${week}.csv"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
