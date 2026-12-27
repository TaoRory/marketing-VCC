import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { postHref, shortDateTime } from "@/components/posts";
import { Badge, DueBadge, StatusBadge, TableShell } from "@/components/ui";
import { vi } from "@/content/vi";
import type { ReportPostRow } from "@/domain/types";

const t = vi.common;

function Title({ row, from }: { row: ReportPostRow; from: string }) {
  return (
    <span className="grid justify-items-start gap-1">
      <Link href={postHref(row.id, from)} className="font-semibold wrap-anywhere underline-offset-4 hover:underline max-md:-my-[11px] max-md:block max-md:py-[11px] print:m-0 print:p-0">{row.title}</Link>
      {row.carriedOver && <Badge tone="info">{vi.reports.carriedOver}</Badge>}
    </span>
  );
}

function Assignee({ row }: { row: ReportPostRow }) {
  return row.assigneeName ?? <span className="font-semibold text-danger">{t.unassigned}</span>;
}

/** Chưa đăng thì nói rõ bước đang làm, đã đăng thì hiện giờ đăng thật. */
function Published({ row }: { row: ReportPostRow }) {
  return (
    <span className="grid justify-items-start gap-1">
      <span className="whitespace-nowrap">{row.publishedAt ? shortDateTime(new Date(row.publishedAt)) : vi.reports.notPublished}</span>
      {row.status !== "published" && <StatusBadge status={row.status} label={vi.status[row.status]} />}
      {row.status !== "cancelled" && <DueBadge state={row.dueState} label={vi.due[row.dueState]} className="md:whitespace-nowrap print:whitespace-normal" />}
    </span>
  );
}

/** Trên giấy hiện địa chỉ thay cho chữ "Mở bài". */
function PublishedLink({ row }: { row: ReportPostRow }) {
  if (!row.publishedUrl) return <span className="text-muted">—</span>;
  return (
    <a href={row.publishedUrl} target="_blank" rel="noopener noreferrer"
      className="ui-target inline-flex items-center gap-1.5 font-semibold whitespace-nowrap underline underline-offset-4 print:font-normal print:whitespace-normal">
      <span className="print:hidden">{vi.reports.openPost}<span className="sr-only">: {row.title}</span></span>
      <ExternalLink size={14} className="shrink-0 print:hidden" aria-hidden />
      <span className="print-only wrap-anywhere">{row.publishedUrl}</span>
    </a>
  );
}

/** Danh sách bài của tuần với giờ hẹn, giờ đăng thật và liên kết. Dùng ở tổng quan tuần và báo cáo (cả bản in). */
export function PostRows({ rows, label, from }: { rows: ReportPostRow[]; label: string; from: string }) {
  return (
    <>
      <TableShell label={label} wrapperClassName="hidden md:block print:block" className="print:table-fixed">
        <colgroup>
          <col className="print:w-[23%]" /><col className="print:w-[14%]" /><col className="print:w-[13%]" />
          <col className="print:w-[13%]" /><col className="print:w-[17%]" /><col />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{t.post}</th>
            <th scope="col">{t.channel}</th>
            <th scope="col">{t.assignee}</th>
            <th scope="col">{t.scheduledAt}</th>
            <th scope="col">{t.publishedAt}</th>
            <th scope="col">{t.publishedUrl}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.id}>
              <td className="min-w-48"><Title row={row} from={from} /></td>
              <td>{row.channelName}</td>
              <td><Assignee row={row} /></td>
              <td className="whitespace-nowrap">{shortDateTime(new Date(row.scheduledAt))}</td>
              <td>
                <Published row={row} />
                {row.publishedByName && (
                  <span className="mt-1 block text-meta text-muted">{vi.post.publishedBy}: {row.publishedByName}</span>
                )}
              </td>
              <td><PublishedLink row={row} /></td>
            </tr>
          ))}
        </tbody>
      </TableShell>
      <ul className="ui-list md:hidden print:hidden">
        {rows.map(row => (
          <li key={row.id} className="grid gap-1.5 py-3">
            <Title row={row} from={from} />
            <p>{row.channelName}. {t.assignee}: <Assignee row={row} /></p>
            <p>{t.scheduledAt}: {shortDateTime(new Date(row.scheduledAt))}</p>
            <div className="flex flex-wrap items-center gap-x-2">{t.publishedAt}: <Published row={row} /></div>
            {row.publishedByName && <p className="text-meta text-muted">{vi.post.publishedBy}: {row.publishedByName}</p>}
            {row.publishedUrl && <PublishedLink row={row} />}
          </li>
        ))}
      </ul>
    </>
  );
}
