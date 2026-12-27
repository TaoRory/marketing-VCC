import { NumberTable } from "@/components/dashboard/number-table";
import { vi } from "@/content/vi";
import type { WeekReport } from "@/domain/types";

const t = vi.dashboard;

/** Theo người phụ trách và theo trụ cột: dùng chung cho tổng quan tuần và báo cáo. */
export function MemberTable({ report }: { report: WeekReport }) {
  return (
    <NumberTable label={t.byMember} nameLabel={vi.common.assignee}
      columns={[t.planned, t.published, t.onTime, t.late, t.overdue]}
      rows={report.members.map((row, i) => ({
        key: row.member?.id ?? `none-${i}`,
        name: row.member?.name ?? vi.common.unassigned,
        cells: [row.planned, row.published, row.onTime, row.late, row.overdue],
      }))} />
  );
}

export function PillarTable({ report }: { report: WeekReport }) {
  return (
    <NumberTable label={t.byPillar} nameLabel={vi.common.pillar} columns={[t.planned, t.published]}
      rows={report.pillars.map(row => ({
        key: row.pillar, name: vi.pillar[row.pillar], cells: [row.planned, row.published],
      }))} />
  );
}
